"""Rule-based extraction of a reference product plus constraints, checked against the catalog without a model.

The rule that matters: nothing the user asked for is dropped. Every constraint is either applied, listed as
not checkable (so no product can be CONFIRMED), or turned into a clarification question.
"""
from __future__ import annotations

import re
from dataclasses import dataclass, field

from pydantic import ValidationError

from app.models.domain import Product
from app.schemas.assistant import Clarification, ClarificationOption, ChatTurn
from app.schemas.query import QuerySpec
from app.services.assistant.resolve import _norm
from app.services.assistant.tools import Evidence
from app.services.catalog import Catalog
from app.services.compatibility import VERDICT_TEXT, module_pair
from app.services.criteria import evaluate
from app.services.mentions import find_mention_spans, wrong_variant

CLARIFY = "Before I check, I need one detail: "
SHOWN = 5
_COMPAT = re.compile(r"\bcompatib\w*|\bbased on\b|\bbuilt on\b|\bfits? (?:in|into|with)\b|\bworks? with\b")
_INTENT = re.compile(r"\b(?:recommend\w*|suggest\w*|find|need\w*|want\w*|looking for|considering)\b")

_WORDS = {"one": 1, "two": 2, "three": 3, "four": 4, "five": 5, "six": 6, "seven": 7, "eight": 8}
_COUNT = r"(\d+|one|two|three|four|five|six|seven|eight)[\s-]*(?:x\s*)?(?:channels?\s*(?:of\s+)?)?"
_FEATURES = {
    "hdmi": r"hdmi", "can_bus": r"can[\s-]?bus|can (?:interface|port)s?|(?<=with )can|(?<=and )can(?! you)|(?<=, )can(?! you)", "m2": r"m\.2(?: slot)?",
    "sim": r"(?<!dual )sim(?: card)?(?: slot)?", "wifi_bluetooth": r"wi-?fi(?: ?/ ?bluetooth)?|bluetooth",
    "displayport": r"display ?port", "serial": r"rs-?232|rs-?485|serial(?: com)?(?: ports?)?",
    "digital_io": r"digital i/?o|gpio", "sd_card": r"(?:micro ?)?sd(?: card)?(?: slot)?|tf card",
    "mpcie": r"mini[\s-]?pcie|mpcie",
}
# Wishes the catalog filters cannot express: reported as not checked, never ignored.
_DESCRIPTORS = ("rugged", "fanless", "waterproof", "dustproof", "shock", "vibration", "outdoor", "compact", "small",
                "lightweight", "cheap", "affordable", "price", "budget", "cost", "storage", "ssd", "nvme", "usb",
                "weight", "dimensions", "certified", "certification", "quiet", "automotive", "medical")
_FILLER = frozenset("""a about additionally also am an and any are around as at available base based be being best board boards box check details fit fits info information industrial just know only see understand whether wondering
build building built can capable carrier choose compatible compatibility computer computers connect connected consider
considering consume consumes consumption could deploy deployment design device devices do does draw draws edge either
find following for from get give good has have having help hi i igx in include includes including input inputs interface
interfaces is it its jetson kit kits know like list looking me module modules must my need needed needs nvidia of on one
operate operates operating option options our out please plus port ports product products provide provides recommend
recommendation require required requirement requirements requires run running should show some something suggest support
supported supporting supports system systems tell than that the their them there these they this those to too tpd tdp
use used uses using want wants we what which will with work working works would you your ai ambient cam camera cameras
degrees memory ram power temperature range performance""".split())


@dataclass
class Request:
    query: QuerySpec | None
    references: list[Product]
    unchecked: list[str] = field(default_factory=list)
    questions: list[str] = field(default_factory=list)
    options: list[Product] = field(default_factory=list)
    notes: list[str] = field(default_factory=list)
    has_constraints: bool = False


def _plain(text: str) -> str:
    t = text.lower().replace("≥", ">=").replace("≤", "<=").replace("℃", "°c")
    t = re.sub(r"\bgigabytes?\b|\bgib\b", "gb", t)
    t = re.sub(r"(\d+\s*gb)\s*\+", r"at least \1 ", t)
    t = re.sub(r"\bnot less than\b", "at least", t)
    return re.sub("[‐-―−﹣－]", "-", t)


class _Extractor:
    def __init__(self, text: str):
        self.text = text
        self.values: dict[str, object] = {}
        self.features: list[str] = []
        self.unchecked: list[str] = []
        self.questions: list[str] = []
        self.notes: list[str] = []

    def take(self, pattern: str) -> list[re.Match]:
        """All matches, blanked out of the text so whatever remains is what was not understood."""
        found = list(re.finditer(pattern, self.text))
        for m in reversed(found):
            self.text = self.text[:m.start()] + " " + self.text[m.end():]
        return found

    def set(self, key: str, value, label: str) -> None:
        if key in self.values and self.values[key] != value:
            self.ask(f"you gave two different values for {label} ({self.values[key]} and {value}). Which one applies?")
        self.values[key] = value

    def ask(self, question: str) -> None:
        if question not in self.questions:
            self.questions.append(question)

    # ------------------------------------------------------------------ individual constraint types
    def memory(self) -> None:
        q = r"(at least|minimum(?: of)?|min\.?|>=|more than|over|at most|maximum(?: of)?|max\.?|up to|under|below|less than|no more than|<=)?"
        tail = r"(?:\s*(or more|or higher|or less|minimum|maximum))?"
        unit = r"\s*gb"
        hits = [(m[1], m[2], m[3]) for m in self.take(rf"{q}\s*(\d+){unit}\s*(?:of\s+)?(?:lpddr\w*\s+)?(?:memory|ram)\b{tail}")]
        hits += [(m[1], m[2], m[3]) for m in self.take(rf"(?:memory|ram)\s*(?:size|capacity)?\s*(?:of|:|is)?\s*{q}\s*(\d+){unit}{tail}")]
        for before, number, after in hits:
            word, n = f"{before or ''} {after or ''}".strip(), int(number)
            if re.search(r"at most|max|up to|under|below|less than|no more than|<=|or less", word):
                strict = bool(re.search(r"under|below|less than", word))
                self.set("max_ram_gb", n - 1 if strict else n, "maximum memory")
            else:
                self.set("min_ram_gb", n + 1 if re.search(r"more than|over", word) else n, "minimum memory")
        for m in self.take(r"\b(\d+)\s*gb\b(?!\s*/s)"):
            self.ask(f"is {m[1]} GB the memory size, or something else such as storage?")

    def power(self) -> None:
        for m in self.take(r"(\d+(?:\.\d+)?)\s*(?:w\s*)?(?:-|to)\s*(\d+(?:\.\d+)?)\s*w(?:atts?)?\b"):
            self.ask(f"you gave a power range of {m[1]}-{m[2]} W. What is the maximum the system may draw?")
        lead = r"(?:power(?:\s+(?:consumption|budget|envelope|draw))?\s*(?:of|:|is)?\s*)?"
        q = r"(at least|minimum(?: of)?|min\.?|more than|over|at most|maximum(?: of)?|max\.?|up to|under|below|less than|no more than|within|<=|>=)?"
        trail = r"(?:\s*(?:of\s+)?(?:power(?:\s+(?:consumption|budget|envelope|draw))?|tdp))?(?:\s*(or less|or lower|maximum|max|budget|or more|minimum))?"
        for m in self.take(rf"{lead}{q}\s*(\d+(?:\.\d+)?)\s*-?\s*w(?:atts?)?\b{trail}"):
            word = f"{m[1] or ''} {m[3] or ''}"
            if re.search(r"at least|min|more than|over|>=|or more", word):
                self.ask("only a maximum power budget can be checked. What is the most the system may draw, in watts?")
                continue
            self.set("max_power_w", float(m[2]), "maximum power (W)")
            self.notes.append(f"Power is treated as a budget: listed power must be {float(m[2]):g} W or less.")

    def temperature(self) -> None:
        unit = r"\s*(?:°\s*c\b|°|deg(?:rees)?(?:\s*c(?:elsius)?)?\b|celsius\b|c\b)"
        for m in self.take(rf"(-\d+)(?:{unit})?\s*(?:to|~|-)\s*\+?(\d+){unit}"):
            self.set("min_temp_c_lte", float(m[1]), "coldest temperature")
            self.set("max_temp_c_gte", float(m[2]), "hottest temperature")
        q = r"(below|under|less than|down to|as low as|at least|above|over|up to|as high as|at|minimum(?: of)?|maximum(?: of)?)?"
        for m in self.take(rf"(?:temperatures?\s*(?:of|:)?\s*)?{q}\s*([-+]?\d+){unit}(?:\s*(or colder|or lower|or hotter|or higher))?"):
            word, n = f"{m[1] or ''} {m[3] or ''}".strip(), float(m[2])
            if re.search(r"below|under|less than", word):
                self.set("min_temp_c_lt", n, "coldest temperature")
            elif re.search(r"down to|as low as|colder|lower", word) or (n < 0 and word in ("", "at", "minimum", "minimum of")):
                self.set("min_temp_c_lte", n, "coldest temperature")
            elif n > 0 and re.search(r"up to|as high as|hotter|higher|above|over|at least|maximum", word):
                self.set("max_temp_c_gte", n, "hottest temperature")
            else:
                self.ask(f"is {n:g} °C the coldest or the hottest temperature the system must work at?")

    def performance(self) -> None:
        q = r"(?:at least|minimum(?: of)?|over|more than|>=)?"
        for m in self.take(rf"{q}\s*(\d[\d,]*(?:\.\d+)?)\s*(int8\s*|fp4\s*|fp32\s*)?(tops|tflops)\b"):
            number, precision, unit = float(m[1].replace(",", "")), (m[2] or "").strip(), m[3]
            if unit == "tops":
                self.set("ai_metric", "AI_TOPS", "AI performance metric")
                if precision == "int8":
                    self.values["ai_precision"] = "INT8"
            elif precision in ("fp4", "fp32"):
                self.set("ai_metric", f"{precision.upper()}_TFLOPS", "AI performance metric")
            else:
                self.ask(f"is {number:g} TFLOPS an FP4 or an FP32 figure? They are not comparable.")
                continue
            self.set("min_ai_performance", number, "minimum AI performance")

    def cameras_and_network(self) -> None:
        for m in self.take(rf"(?:{_COUNT})?(?:\bpoe\+{{0,2}}(?![a-z])|power over ethernet)(?:\s*ports?)?"):
            self.features.append("poe")
            if m[1]:
                self.unchecked.append(f"{_WORDS.get(m[1], m[1])} PoE ports (only PoE presence can be checked, not the count)")
        counts: dict[str, int] = {}
        bare: list[str] = []
        for iface, pattern in (("gmsl", r"gmsl\s*-?2?"), ("mipi", r"mipi(?:\s*csi(?:-?2)?)?")):
            for m in self.take(rf"(?:\b{_COUNT})?\b{pattern}\b(?:\s*cameras?)?(?:\s*inputs?)?"):
                if m[1]:
                    self.set(f"min_{iface}_inputs", int(_WORDS.get(m[1], m[1])), f"{iface.upper()} camera inputs")
                else:
                    bare.append(iface)
        for m in self.take(rf"\b{_COUNT}(?:camera|cam)s?\b(?:\s*inputs?)?"):
            counts["camera"] = int(_WORDS.get(m[1], m[1]))
        for m in self.take(rf"\b{_COUNT}(?:gigabit\s*|gbe\s*)?(?:ethernet|lan)(?:\s*ports?)?"):
            self.set("min_ethernet_ports", int(_WORDS.get(m[1], m[1])), "Ethernet ports")
        n = counts.get("camera")
        for iface in dict.fromkeys(bare):
            key = f"min_{iface}_inputs"
            if key not in self.values:
                self.values[key] = n or 1
                if not n:
                    self.notes.append(f"No {iface.upper()} camera count was given, so at least one input is required.")
            n = None
        if n is not None:
            if "poe" in self.features:
                self.set("min_ethernet_ports", n, "Ethernet ports")
                self.notes.append(f"{n} PoE cameras are checked as PoE support and at least {n} Ethernet ports.")
            elif not any(k in self.values for k in ("min_gmsl_inputs", "min_mipi_inputs")):
                self.ask(f"how do the {n} cameras connect: GMSL, MIPI or PoE network cameras?")

    def connectivity(self) -> None:
        for m in self.take(r"\b(5g|4g(?:\s*/\s*lte)?|lte|cellular)\b(?:\s*(?:modem|connectivity))?"):
            self.set("cellular", "5G" if m[1] == "5g" else "any" if m[1] == "cellular" else "LTE", "cellular")
        for key, pattern in _FEATURES.items():
            for m in self.take(rf"(?:\b{_COUNT})?(?<![a-z0-9])(?:{pattern})(?![a-z0-9])"):
                self.features.append(key)
                if m[1]:
                    self.unchecked.append(f"{m[0].strip()} (only presence can be checked, not the count)")

    def scope(self, has_reference: bool) -> None:
        kinds = []
        if self.take(r"\b(?:developer|dev) kits?\b"):
            kinds.append("developer_kit")
        if self.take(r"\b(?:board kits?|carrier boards?)\b"):
            kinds.append("board_kit")
        if re.search(r"\b(?:systems?|computers?|box pc)\b", self.text):
            kinds.append("system")
        elif not has_reference and re.search(r"\b(?:a|which|find|recommend) (?:\w+ )?modules?\b", self.text):
            kinds.append("module")
        if kinds:
            self.values["category"] = kinds
        if not has_reference:
            for family in ("jetson", "igx"):
                if re.search(rf"\b{family}\b", self.text):
                    self.values["platform"] = family.upper() if family == "igx" else "Jetson"

    def leftovers(self) -> None:
        """Anything still unexplained is either a question (a named quantity with no value) or 'not checked'."""
        for words, key, question in (
                (r"\b(?:memory|ram)\b", ("min_ram_gb", "max_ram_gb"), "how much memory do you need, in GB?"),
                (r"\bpower\b", ("max_power_w",), "what is the maximum power the system may draw, in watts?"),
                (r"\btemperature\b", ("min_temp_c_lt", "min_temp_c_lte", "max_temp_c_gte"),
                 "what temperature range must the system operate in, in °C?"),
                (r"\bperformance\b", ("min_ai_performance",), "what AI performance do you need (TOPS, FP4 or FP32 TFLOPS)?"),
                (r"\bcameras?\b", ("min_gmsl_inputs", "min_mipi_inputs", "min_ethernet_ports"),
                 "which cameras do you mean: how many, and GMSL, MIPI or PoE?")):
            if re.search(words, self.text) and not any(k in self.values for k in key):
                if not any("camera" in q for q in self.questions) or "camera" not in question:
                    self.ask(question)
        rest = [w for w in re.findall(r"[a-z0-9][a-z0-9+./-]*", self.text) if w.strip(".-/") and w.strip(".-/") not in _FILLER]
        soft = {"low", "high", "enough", "lots", "large", "fast", "more", "least", "most"}
        rest = [w.strip(".") for w in rest if not (w in soft and self.questions)]
        if rest:
            self.unchecked.append(" ".join(dict.fromkeys(rest)))


def parse(catalog: Catalog, message: str) -> Request:
    text = _plain(message)
    spans = find_mention_spans(catalog, message)
    exact = {c[0].product_id for _, c in spans if len(c) == 1}
    references: list[Product] = []
    questions: list[str] = []
    options: list[Product] = []
    for phrase, candidates in spans:
        pattern = r"[\s\-_]*".join(re.sub(r"(\d)(gb|tb)$", r"\1\\s*\2", re.escape(t).replace("\\.", ".")) for t in phrase.split())
        m = re.search(rf"(?<![a-z0-9]){pattern}(?![a-z0-9])", text)
        other = wrong_variant(text[m.end():], candidates) if m else None
        if m:
            text = text[:m.start()] + " " + text[m.end() + (len(other[0]) if other else 0):]
        if len(candidates) > 1:
            if not any(c.product_id in exact for c in candidates):
                questions.append(f"'{phrase}' matches several catalog products. Which one do you mean?")
                options = candidates[:6]
        elif other and sum(c[0].product_id == candidates[0].product_id for _, c in spans if len(c) == 1) < 2:
            questions.append(f"'{phrase} {other[1].upper()}' is not in the catalog. Did you mean {candidates[0].name}?")
            options = candidates
        elif candidates[0] not in references:
            references.append(candidates[0])

    x = _Extractor(text)
    for phrase in (r"\bpower over ethernet\b",):     # must not be read as a power requirement
        x.text = re.sub(phrase, "poe", x.text)
    x.text = re.sub(r"\b(?:no|not) more than\b", "at most", x.text)
    x.cameras_and_network()
    x.connectivity()
    x.temperature()
    x.performance()
    x.power()
    x.memory()
    if re.search(r"\b(?:without|except|excluding|no|not)\b", x.text):
        x.ask("I can't apply exclusions. Please restate the request using only what the system must have.")
        x.text = re.sub(r"\b(?:without|except|excluding|no|not)\b", " ", x.text)
    if re.search(r"\bor\b", x.text):
        x.ask("you listed alternatives with 'or'. Which one is required?")
        x.text = re.sub(r"\bor\b", " ", x.text)
    x.scope(bool(references))
    x.leftovers()
    if x.values.get("min_ram_gb", 0) > x.values.get("max_ram_gb", float("inf")):
        x.ask("the minimum memory is larger than the maximum. What memory size do you need?")
    values = dict(x.values)
    if x.features:
        values["features"] = list(dict.fromkeys(x.features))
    try:
        query = QuerySpec(**values)
    except ValidationError:
        query = None
        x.ask("those requirements contradict each other. Please restate them.")
    checked = any(k not in ("category", "platform") for k in values)
    unsupported = any(re.search(rf"\b(?:{'|'.join(_DESCRIPTORS)}|ip\d\d)\b", u) for u in x.unchecked)
    return Request(query, references, x.unchecked, questions + x.questions, options, x.notes,
                   has_constraints=checked or unsupported or bool(x.questions) or any("PoE" in u for u in x.unchecked))


def _merged(message: str, history: list[ChatTurn]) -> str:
    """A short reply to our own clarification question continues the original request."""
    if (len(history) >= 2 and history[-1].role == "assistant" and history[-1].content.startswith(CLARIFY)
            and history[-2].role == "user" and len(message.split()) <= 8):
        return f"{history[-2].content} {message}"
    return message


def takes_over(req: Request, text: str) -> bool:
    """Requirement queries only: a named product with no constraint stays a compatibility or lookup question."""
    plain = _plain(text)
    compat, intent = bool(_COMPAT.search(plain)), bool(_INTENT.search(plain))
    if req.references or req.options:
        return (compat or intent) and (req.has_constraints or (intent and bool(req.unchecked)))
    return bool(re.search(r"\bcompatib", plain)) and req.has_constraints


def requirement_evidence(catalog: Catalog, message: str, history: list[ChatTurn]) -> tuple[Evidence, str, dict] | None:
    """(evidence, answer text with spec ids, understanding), or None when this is not a requirement query."""
    text = _merged(message, history)
    req = parse(catalog, text)
    if not takes_over(req, text):
        return None
    ev = Evidence("recommend")
    modules = [p for p in req.references if p.category == "module"]
    named = [p for p in req.references if p.category != "module"]
    understanding: dict = {"intent": "recommend", "reference_products": [p.name for p in req.references],
                           "not_checked": req.unchecked}
    if len(modules) > 1:
        req.questions.append("you named several modules. Which one should the system be based on?")
        req.options = modules
    if named and _INTENT.search(_plain(text)) and not _COMPAT.search(_plain(text)):
        req.questions.append(f"should I check {named[0].name} against these requirements, or find other systems?")
    if req.questions:
        question = CLARIFY + req.questions[0]
        if len(req.questions) > 1:
            question += " Also: " + " ".join(req.questions[1:])
        ev.clarification = Clarification(question=question, options=[ClarificationOption(product_id=p.product_id, name=p.name)
                                                                     for p in req.options])
        ev.direct_reply = question
        return ev, "", understanding

    query = req.query
    wanted = query.category or (["system", "board_kit", "developer_kit"] if modules else None)
    pool = named or [p for p in catalog.products.values() if not wanted or p.category in wanted]
    checks = query.model_copy(update={"category": None})
    rows = []
    for p in pool:
        results = []                                             # (label, status, detail, [(product, spec)])
        for module in modules:
            pair = module_pair(module, p)
            status = {"LISTED": "CONFIRMED", "NOT_STATED": "NOT_MET"}.get(pair.verdict, "UNVERIFIED")
            results.append((f"Based on {module.name}", status, VERDICT_TEXT[pair.verdict],
                            [(o, s) for o, s in pair.evidence if o is p]))
        if checks.active():
            for r in evaluate(p, checks):
                status = {"MET": "CONFIRMED"}.get(r.status, r.status)
                results.append((r.label, status, r.detail, [(p, s) for s in r.evidence]))
        for item in req.unchecked:
            results.append((item, "UNVERIFIED", "the catalog filters cannot check this", []))
        states = [s for _, s, _, _ in results]
        overall = "NOT_MET" if "NOT_MET" in states else "UNVERIFIED" if "UNVERIFIED" in states or not states else "CONFIRMED"
        rows.append((overall, states.count("NOT_MET"), states.count("UNVERIFIED"), -states.count("CONFIRMED"), p.name, p, results))
    order = {"CONFIRMED": 0, "UNVERIFIED": 1, "NOT_MET": 2}
    rows.sort(key=lambda r: (order[r[0]], r[1], r[2], r[3], r[4]))

    label = {"CONFIRMED": "CONFIRMED", "UNVERIFIED": "UNVERIFIED", "NOT_MET": "NOT MET"}
    total = {k: [r[4] for r in rows if r[0] == k] for k in order}
    lines = [f"**Answer** - Checked {len(rows)} product(s): {len(total['CONFIRMED'])} CONFIRMED, "
             f"{len(total['UNVERIFIED'])} UNVERIFIED, {len(total['NOT_MET'])} NOT MET."]
    for overall, *_, name, p, results in rows[:SHOWN]:
        ev.add_product(p)
        ev.statuses[name] = overall
        lines.append(f"\n**{name}** - {label[overall]}")
        for requirement, status, detail, evidence in results:
            cites = ""
            for owner, spec in evidence:
                ev.fact(spec, owner)
                cites += f"[{spec.spec_id}]"
            lines.append(f"- {label[status]}: {requirement} - {detail.rstrip('.')} {cites}".rstrip())
    rest = rows[SHOWN:]
    for key in order:
        names = [r[4] for r in rest if r[0] == key]
        if names:
            lines.append(f"\nAlso {label[key]}: {', '.join(names)}.")
    for note in req.notes:
        ev.limit(note)
    if req.unchecked:
        ev.limit("Not checked against the catalog: " + "; ".join(req.unchecked) + ". No product can be confirmed for this.")
    if not req.references:
        ev.limit("No reference product was named, so module compatibility was not checked. Name a module to add it.")
    if modules:
        ev.limit("'Based on' reflects what system datasheets state; an unconfirmed variant is not assumed to fit.")
    if not req.unchecked and not modules and not named:
        understanding["requirements"] = query.model_dump(exclude_none=True, exclude_defaults=True)
    return ev, "\n".join(lines), understanding
