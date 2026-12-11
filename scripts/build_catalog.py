"""Build data/nvidia_product_catalog.xlsx from the datasheet PDFs.

Deterministic ingestion: PyMuPDF table extraction + regex checks. No LLM / AI calls.

Usage (from the project root):
    python scripts/build_catalog.py [--pdf-dir datasheets] [--out data/nvidia_product_catalog.xlsx]

Rules enforced:
  * Values are kept verbatim (only line-wrap whitespace is collapsed).
  * Every specification row carries source PDF filename + page number.
  * Missing values stay blank; nothing is inferred.
  * Conflicts / ambiguities are written to the `Flags` sheet and referenced from
    the affected specification rows.
  * Every PDF is verified: the extracted table cells must account for ALL text
    that follows the table header on the page (no silently dropped rows).
"""
from __future__ import annotations

import argparse
import re
import sys
from collections import defaultdict
from pathlib import Path

import fitz  # PyMuPDF
from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter

HEADER = ["Spec type", "Attribute", "Value"]
SUMMARY_SPEC_TYPE = "Datasheet Summary"
SUMMARY_ATTR = "Summary (page text above table)"


def norm(text: str | None) -> str:
    """Collapse line-wrap whitespace only; characters are untouched."""
    return re.sub(r"\s+", " ", text or "").strip()


def squash(text: str) -> str:
    return re.sub(r"\s+", "", text)


# --------------------------------------------------------------------------- #
# Extraction
# --------------------------------------------------------------------------- #
def extract_pdf(path: Path) -> dict:
    """Return {'title','summary','rows':[(page,type,attr,value)],'problems':[...]}."""
    with fitz.open(path) as doc:
        return _extract_open(path, doc)


def _extract_open(path: Path, doc) -> dict:
    out = {"file": path.name, "pages": len(doc), "title": "", "summary": "",
           "rows": [], "problems": []}
    for pno, page in enumerate(doc, start=1):
        text = page.get_text()
        tables = page.find_tables().tables
        if len(tables) != 1:
            out["problems"].append(f"page {pno}: expected 1 table, found {len(tables)}")
        page_rows = []
        for t in tables:
            for r in t.extract():
                cells = [norm(c) for c in r]
                if cells == HEADER:
                    continue
                if len(cells) != 3:
                    out["problems"].append(f"page {pno}: row with {len(cells)} cells: {cells}")
                    continue
                page_rows.append(cells)
        # Completeness check: table cells must account for every character after the header.
        if "Spec type" in text and "Value" in text.split("Spec type", 1)[1]:
            after = text.split("Spec type", 1)[1].split("Value", 1)[1]
            if squash(after) != squash("".join("".join(c) for c in page_rows)):
                out["problems"].append(f"page {pno}: table cells do not account for all page text")
        # Page-1 header: "Page 1 / <title> / <summary...> / Specifications"
        if pno == 1:
            head = text.split("Specifications", 1)[0].split("\n")
            head = [h for h in head if h.strip()]
            if head and re.fullmatch(r"Page \d+", head[0].strip()):
                head = head[1:]
            out["title"] = norm(head[0]) if head else ""
            out["summary"] = norm(" ".join(head[1:]))
        for typ, attr, val in page_rows:
            out["rows"].append((pno, typ, attr, val))
    if not out["title"]:
        out["problems"].append("no product title found")
    if not out["rows"]:
        out["problems"].append("no specification rows found")
    return out


# --------------------------------------------------------------------------- #
# Conflict / ambiguity detection (deterministic)
# --------------------------------------------------------------------------- #
PERF_CLAIM = re.compile(
    r"(?P<num>\d[\d,]*(?:\.\d+)?)\s*(?P<fmt>INT8 TOPS|FP4 TFLOPS|FP16 TFLOPS|FP16 GFLOPS|TOPS|TFLOPS|GFLOPS)"
    r"(?:\s*\((?P<qual>sparse|dense|Super mode)\))?", re.I)
NUM = re.compile(r"-?\d[\d,]*(?:\.\d+)?")


def to_num(s: str) -> float:
    return float(s.replace(",", ""))


def nums(s: str) -> list[float]:
    return [to_num(n) for n in NUM.findall(s)]


def detect_flags(p: dict) -> list[dict]:
    """Return flags: {severity, kind, attribute, message, pages}."""
    flags: list[dict] = []
    rows = p["rows"]
    by_attr: dict[str, list[tuple]] = defaultdict(list)
    for r in rows:
        by_attr[r[2]].append(r)

    def add(sev, kind, attr, msg, page=1):
        flags.append({"severity": sev, "kind": kind, "attribute": attr, "message": msg, "page": page})

    # 1. Same attribute listed more than once with different values.
    for attr, rs in by_attr.items():
        vals = {r[3] for r in rs}
        if len(rs) > 1 and len(vals) > 1:
            add("CONFLICT", "DUPLICATE_ATTRIBUTE_DIFFERENT_VALUES", attr,
                f"'{attr}' appears {len(rs)}x with different values: " + " | ".join(sorted(vals)), rs[0][0])

    # 2. AI-performance figures: is the precision / sparsity basis stated?
    perf_attrs = [a for a in by_attr if re.search(r"TOPS|TFLOPS|GFLOPS", a)]
    table_nums = {a: [n for r in by_attr[a] for n in nums(r[3])] for a in perf_attrs}
    claims = [(m, to_num(m.group("num"))) for m in PERF_CLAIM.finditer(p["summary"])]
    for m, n in claims:
        if not any(n in ns for ns in table_nums.values()):
            add("AMBIGUOUS", "HEADLINE_PERF_NOT_IN_TABLE", "",
                f"Summary states '{m.group(0)}' but no performance attribute in the table has the value "
                f"{m.group('num')} (different metric or precision; do not treat as a table value).")
    basis_rows = by_attr.get("AI Performance Basis", [])
    basis_text = " ".join(r[3] for r in basis_rows)
    for attr in [a for a in by_attr if re.search(r"Max AI Performance.*\(TOPS\)", a)]:
        vals = nums(by_attr[attr][0][3])
        is_super = "Super mode" in attr
        if basis_rows and (not is_super or "Super" in basis_text):
            continue  # basis is stated in the table
        q = [m for m, n in claims if n in vals and (m.group("fmt").upper() != "TOPS" or m.group("qual"))]
        if q:
            add("AMBIGUOUS", "PERF_FORMAT_ONLY_IN_SUMMARY", attr,
                f"Table lists '{attr}' = {by_attr[attr][0][3]} without a precision/sparsity basis; the summary "
                f"qualifies it as '{q[0].group(0)}'. Use the summary wording for precision/sparsity.",
                by_attr[attr][0][0])
        else:
            extra = (f" (the table's basis row '{basis_text}' covers only the base mode)" if basis_rows else "")
            add("AMBIGUOUS", "PERF_BASIS_UNSTATED", attr,
                f"'{attr}' = {by_attr[attr][0][3]} has no stated precision (INT8/FP4/...) or sparse/dense "
                f"basis{extra}.", by_attr[attr][0][0])

    # 3. Memory: summary vs table.
    if "Memory" in by_attr:
        tm = nums(by_attr["Memory"][0][3])
        for mm in re.finditer(r"(\d+)\s*GB\b(?:\s*(?:LPDDR\w*|memory))?", p["summary"]):
            pass  # handled below with explicit checks
        sm = re.findall(r"\b(\d+)\s*GB\s*(?:LPDDR\w*|memory)", p["summary"], re.I)
        if sm and tm and float(sm[0]) not in tm:
            add("CONFLICT", "MEMORY_SUMMARY_VS_TABLE", "Memory",
                f"Summary says {sm[0]}GB memory; table 'Memory' = {by_attr['Memory'][0][3]}.")

    # 4. Power / bandwidth: summary figures vs base and Super-mode table rows.
    sp = re.search(r"(\d+(?:\.\d+)?)\s*[\u2013\-~]\s*(\d+(?:\.\d+)?)\s*W\b", p["summary"])
    if sp and "Power Envelope" in by_attr:
        want = (float(sp.group(1)), float(sp.group(2)))
        def rng(a):
            v = nums(by_attr[a][0][3].replace("\u2013", " "))
            return (v[0], v[-1]) if v else None
        base_r = rng("Power Envelope")
        sup_r = rng("Power Envelope, Super mode") if "Power Envelope, Super mode" in by_attr else None
        if want == base_r:
            pass
        elif want == sup_r:
            add("AMBIGUOUS", "SUMMARY_USES_SUPER_MODE_VALUE", "Power Envelope",
                f"Summary power '{sp.group(0)}' equals the Super-mode envelope "
                f"({by_attr['Power Envelope, Super mode'][0][3]}); base mode is {by_attr['Power Envelope'][0][3]}.")
        else:
            add("CONFLICT", "POWER_SUMMARY_VS_TABLE", "Power Envelope",
                f"Summary power range '{sp.group(0)}' differs from table '{by_attr['Power Envelope'][0][3]}'.")
    elif sp and "Power Envelope" not in by_attr and "Max Power Consumption" not in by_attr:
        add("AMBIGUOUS", "POWER_ONLY_IN_SUMMARY", "Power",
            f"Summary states '{sp.group(0)}' but the table has no power attribute.")
    up = re.search(r"up to (\d+(?:\.\d+)?)\s*W\b", p["summary"], re.I)
    if up and "Power Envelope" not in by_attr and "Max Power Consumption" not in by_attr:
        add("AMBIGUOUS", "POWER_ONLY_IN_SUMMARY", "Power",
            f"Summary states '{up.group(0)}' but the table has no power attribute.")
    bw = re.search(r"\((\d+(?:\.\d+)?)\s*GB/s\)", p["summary"])
    if bw and "Memory Bandwidth (GB/s)" in by_attr:
        n = float(bw.group(1))
        b_n = nums(by_attr["Memory Bandwidth (GB/s)"][0][3])
        s_n = nums(by_attr["Memory Bandwidth, Super mode (GB/s)"][0][3]) if "Memory Bandwidth, Super mode (GB/s)" in by_attr else []
        if n in b_n:
            pass
        elif n in s_n:
            add("AMBIGUOUS", "SUMMARY_USES_SUPER_MODE_VALUE", "Memory Bandwidth (GB/s)",
                f"Summary bandwidth '{bw.group(0)}' equals the Super-mode value; base mode is "
                f"{by_attr['Memory Bandwidth (GB/s)'][0][3]} GB/s.")
        else:
            add("CONFLICT", "BANDWIDTH_SUMMARY_VS_TABLE", "Memory Bandwidth (GB/s)",
                f"Summary '{bw.group(0)}' differs from table '{by_attr['Memory Bandwidth (GB/s)'][0][3]}'.")
    if re.search(r"dGPU", p["summary"]) and re.search(r"up to", p["summary"], re.I):
        add("AMBIGUOUS", "CONFIG_DEPENDENT_FIGURES", "",
            "Summary performance/power figures depend on dGPU configuration ('up to ...', '... without dGPU'); "
            "the table does not say which configuration its values describe.")

    # 5. Operating temperature: summary vs table (third-party systems).
    mn = by_attr.get("Min Operating Temp (device)")
    mx = by_attr.get("Max Operating Temp (device)")
    st = re.search(r"(-\d+)\s*(?:to|~)\s*\+?(\d+)\s*[°]?\s*C", p["summary"])
    if st and mn and mx:
        a, b = nums(mn[0][3])[0], nums(mx[0][3])[0]
        if (float(st.group(1)), float(st.group(2))) != (a, b):
            add("CONFLICT", "TEMP_SUMMARY_VS_TABLE", "Operating Temp",
                f"Summary temperature range '{st.group(0)}' differs from table min/max "
                f"'{mn[0][3]}' / '{mx[0][3]}'.")
    if mn and mx:
        if nums(mn[0][3])[0] > nums(mx[0][3])[0]:
            add("CONFLICT", "TEMP_MIN_GT_MAX", "Operating Temp", "Min operating temp exceeds max.")
    if "Operating Temp Condition" in by_attr:
        add("AMBIGUOUS", "TEMP_RANGE_CONDITIONAL", "Operating Temp Condition",
            "Operating temperature range is conditional: " + by_attr["Operating Temp Condition"][0][3])
    st2 = re.search(r"(-\d+)\s*~\s*(\d+)\s*C", p["summary"])
    if st2 and not (mn and mx):
        add("AMBIGUOUS", "TEMP_ONLY_IN_SUMMARY", "Operating Temp",
            f"Operating temperature '{st2.group(0)}' appears only in the summary text, not in the table.")

    # 6. GMSL / camera counts: summary vs table.
    gm = re.search(r"(\d+)\s*GMSL2?", p["summary"], re.I)
    if gm:
        if "GMSL Camera Inputs" not in by_attr:
            add("AMBIGUOUS", "GMSL_ONLY_IN_SUMMARY", "GMSL Camera Inputs",
                f"Summary states '{gm.group(0)}' but the table has no GMSL Camera Inputs row.")
        elif float(gm.group(1)) not in nums(by_attr["GMSL Camera Inputs"][0][3]):
            add("CONFLICT", "GMSL_SUMMARY_VS_TABLE", "GMSL Camera Inputs",
                f"Summary '{gm.group(0)}' vs table '{by_attr['GMSL Camera Inputs'][0][3]}'.")

    # 7. Price present only as summary text.
    pr = re.search(r"\$\s?\d[\d,]*(?:\.\d+)?", p["summary"])
    if pr:
        add("INFO", "PRICE_IN_SUMMARY_ONLY", "Price",
            f"Summary contains a price '{pr.group(0)}' (not a table attribute); it is a single list-price mention.")

    # 8. Module vs system: product has module list and system-level traits.
    if "Compute Modules" in by_attr and "Device Type" not in by_attr:
        add("INFO", "SYSTEM_WITH_MODULE", "Compute Modules",
            "Complete system built on a Jetson module; system specs must not be mixed with module specs. "
            f"Module: {by_attr['Compute Modules'][0][3]}")
    dt = by_attr.get("Device Type", [("", "", "", "")])[0][3]
    if dt in ("Developer Kit", "Board Kit"):
        add("INFO", "KIT_NOT_MODULE", "Device Type",
            f"Device Type is '{dt}': a kit, not a bare module. Rows such as Form Factor may describe the "
            "included module; do not mix with the standalone module datasheet.")
    if "Compute Modules" not in by_attr and "Manufacturer" in by_attr and "Compute Module Families" in by_attr:
        add("INFO", "MODULE_VARIANT_UNSPECIFIED", "Compute Module Families",
            f"System lists only the module family ('{by_attr['Compute Module Families'][0][3]}'), not the exact "
            "module variant; module-level figures (memory, TOPS) must not be assumed.")
    return flags


def cross_flags(products: list[dict]) -> None:
    """System-vs-module comparisons across datasheets (adds to p['flags'])."""
    titles = {p["title"].lower(): p for p in products}
    for p in products:
        by = {r[2]: r for r in p["rows"]}
        if "Compute Modules" not in by:
            continue
        name = by["Compute Modules"][3]
        mod = titles.get(name.lower())
        if not mod:
            p["flags"].append({"severity": "INFO", "kind": "MODULE_NOT_IN_CATALOG",
                               "attribute": "Compute Modules", "page": by["Compute Modules"][0],
                               "message": f"System uses '{name}', which has no datasheet in this catalog; "
                                          "module-level specs are unavailable."})
            continue
        mby = {r[2]: r for r in mod["rows"]}
        for attr in ("Max AI Performance (TOPS)", "Memory"):
            if attr in by and attr in mby and nums(by[attr][3]) != nums(mby[attr][3]):
                basis = by.get("AI Performance Basis", [0, 0, 0, ""])[3]
                p["flags"].append({"severity": "CONFLICT", "kind": "SYSTEM_VS_MODULE_VALUE", "attribute": attr,
                    "page": by[attr][0],
                    "message": f"System '{p['title']}' lists {attr} = {by[attr][3]}"
                               + (f" (basis: {basis})" if attr.startswith("Max AI") and basis else "")
                               + f" but its module '{mod['title']}' datasheet lists {mby[attr][3]}"
                               + (f" (basis: {mby['AI Performance Basis'][3]})" if "AI Performance Basis" in mby else "")
                               + ". Both are kept; they are not interchangeable."})


# --------------------------------------------------------------------------- #
# Workbook
# --------------------------------------------------------------------------- #
def slug(filename: str) -> str:
    return re.sub(r"_datasheet\.pdf$", "", filename, flags=re.I)


def write_workbook(products: list[dict], out: Path) -> dict:
    wb = Workbook()
    ws_p = wb.active
    ws_p.title = "Products"
    ws_s = wb.create_sheet("Specifications")
    ws_f = wb.create_sheet("Flags")
    ws_l = wb.create_sheet("Extraction_Log")

    ws_p.append(["product_id", "product_name", "manufacturer", "device_type", "product_line",
                 "source_pdf", "pages", "spec_count", "flag_count", "datasheet_summary"])
    ws_s.append(["spec_id", "product_id", "product_name", "spec_type", "attribute", "value",
                 "source_pdf", "page", "flag_ids"])
    ws_f.append(["flag_id", "product_id", "product_name", "severity", "kind", "attribute",
                 "message", "source_pdf", "page"])
    ws_l.append(["source_pdf", "status", "pages", "table_rows_extracted", "flags", "problems"])

    sid = fid = 0
    stats = {"products": 0, "specs": 0, "failures": [], "flags": []}
    for p in sorted(products, key=lambda x: x["pid"]):
        if p["problems"]:
            stats["failures"].append((p["file"], p["problems"]))
            ws_l.append([p["file"], "FAILED", p["pages"], len(p["rows"]), 0, "; ".join(p["problems"])])
            continue
        flags = p["flags"]
        flag_ids: dict[str, list[str]] = defaultdict(list)
        for fl in flags:
            fid += 1
            fl["id"] = f"F{fid:03d}"
            flag_ids[fl["attribute"]].append(fl["id"])
            ws_f.append([fl["id"], p["pid"], p["title"], fl["severity"], fl["kind"], fl["attribute"],
                         fl["message"], p["file"], fl["page"]])
            stats["flags"].append((p["pid"], fl))
        by = {r[2]: r[3] for r in p["rows"]}
        ws_p.append([p["pid"], p["title"], by.get("Manufacturer", ""), by.get("Device Type", ""),
                     by.get("Product Line", ""), p["file"], p["pages"], len(p["rows"]) + 1,
                     len(flags), p["summary"]])
        sid += 1
        ws_s.append([f"S{sid:04d}", p["pid"], p["title"], SUMMARY_SPEC_TYPE, SUMMARY_ATTR,
                     p["summary"], p["file"], 1, ",".join(sum(
                         [v for k, v in flag_ids.items() if k == ""], []))])
        for page, typ, attr, val in p["rows"]:
            sid += 1
            ws_s.append([f"S{sid:04d}", p["pid"], p["title"], typ, attr, val, p["file"], page,
                         ",".join(flag_ids.get(attr, []))])
        ws_l.append([p["file"], "OK", p["pages"], len(p["rows"]), len(flags), ""])
        stats["products"] += 1
        stats["specs"] += len(p["rows"]) + 1

    # Formatting
    green = PatternFill("solid", fgColor="76B900")
    for ws, widths in ((ws_p, [30, 36, 14, 18, 18, 50, 7, 11, 11, 90]),
                       (ws_s, [9, 30, 36, 18, 34, 60, 50, 6, 14]),
                       (ws_f, [8, 30, 36, 11, 36, 30, 100, 50, 6]),
                       (ws_l, [55, 9, 7, 20, 7, 80])):
        for c in ws[1]:
            c.font = Font(bold=True, color="FFFFFF")
            c.fill = green
        for i, w in enumerate(widths, start=1):
            ws.column_dimensions[get_column_letter(i)].width = w
        ws.freeze_panes = "A2"
        ws.auto_filter.ref = ws.dimensions
        for row in ws.iter_rows(min_row=2):
            for c in row:
                c.alignment = Alignment(wrap_text=True, vertical="top")
                if isinstance(c.value, str) and c.value[:1] in "=+-@":
                    c.data_type = "s"  # keep values like "-25 °C" as text, never formulas
    out.parent.mkdir(parents=True, exist_ok=True)
    wb.save(out)
    return stats


def main() -> int:
    ap = argparse.ArgumentParser()
    root = Path(__file__).resolve().parent.parent
    ap.add_argument("--pdf-dir", type=Path, default=root / "datasheets")
    ap.add_argument("--out", type=Path, default=root / "data" / "nvidia_product_catalog.xlsx")
    ap.add_argument("--expected", type=int, default=20, help="expected number of PDFs")
    a = ap.parse_args()

    pdfs = sorted(a.pdf_dir.glob("*.pdf"))
    if len(pdfs) != a.expected:
        print(f"ERROR: found {len(pdfs)} PDFs, expected {a.expected}", file=sys.stderr)
        return 2
    products = []
    for f in pdfs:
        p = extract_pdf(f)
        p["pid"] = slug(f.name)
        p["flags"] = [] if p["problems"] else detect_flags(p)
        products.append(p)
    cross_flags([p for p in products if not p["problems"]])
    stats = write_workbook(products, a.out)
    print(f"PDFs processed : {len(pdfs)}")
    print(f"Products       : {stats['products']}")
    print(f"Spec rows      : {stats['specs']} (incl. one summary row per product)")
    print(f"Flags          : {len(stats['flags'])}")
    print(f"Failures       : {len(stats['failures'])}")
    for f, probs in stats["failures"]:
        print("  FAIL", f, probs)
    print(f"Wrote {a.out}")
    return 1 if stats["failures"] else 0


if __name__ == "__main__":
    sys.exit(main())
