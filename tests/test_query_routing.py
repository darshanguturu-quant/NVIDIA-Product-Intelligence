"""Requirement queries go to the criteria engine; nothing the user asked for is dropped. No model needed."""
import json

import pytest

from app.services.assistant.requirements import CLARIFY, parse


class _LLM:
    model = "fake"

    def __init__(self, understanding=None):
        self.u, self.calls = understanding, 0

    def complete(self, messages, **_):
        self.calls += 1
        assert self.u is not None, "this route must not call the model"
        return json.dumps(self.u if "(UNDERSTAND)" in messages[0]["content"] else {"answer": ""})


@pytest.fixture
def ask(client):
    saved = client.app.state.llm

    def _ask(message, llm=None, history=()):
        client.app.state.llm = llm or _LLM()
        r = client.post("/api/assistant/chat", json={"message": message, "history": list(history)})
        assert r.status_code == 200, r.text
        return r.json()

    yield _ask
    client.app.state.llm = saved


def status_of(j, name):
    pid = next(p["product_id"] for p in j["products"] if p["name"] == name)
    return j["product_statuses"][pid]


def test_reference_module_plus_camera_inputs(ask):
    j = ask("Recommend a system based on Orin NX 16GB with 4 GMSL inputs.")
    assert j["route"] == "requirements" and j["intent"] == "recommend" and j["telemetry"]["llm_calls"] == 0
    assert j["understanding"]["reference_products"] == ["Jetson Orin NX 16GB"]
    a = j["answer"]
    assert "Based on Jetson Orin NX 16GB" in a and "GMSL Camera Inputs >= 4" in a
    assert "0 CONFIRMED" in a                      # no catalogued system states both
    assert "requirements" not in j["understanding"]  # the form cannot express "based on", so nothing is handed to it


def test_each_requirement_is_classified_on_its_own(ask):
    j = ask("I need a system compatible with Jetson AGX Xavier 32GB with PoE, operating down to -20°C")
    assert status_of(j, "NRU-120S") == "CONFIRMED"
    block = j["answer"].split("**NRU-120S** - CONFIRMED")[1].split("\n\n")[0]
    assert block.count("- CONFIRMED:") == 3 and j["sources"]


def test_power_budget_without_a_reference(ask):
    j = ask("Find a compatible system with 30W power consumption.")
    assert j["route"] == "requirements" and j["understanding"]["requirements"]["max_power_w"] == 30
    assert "Power <= 30 W" in j["answer"] and "No reference product was named" in j["answer"]
    assert "UNVERIFIED: Power <= 30 W" in j["answer"] or "CONFIRMED: Power <= 30 W" in j["answer"]
    assert "30 W or less" in j["answer"]


def test_which_system_supports_poe_keeps_its_existing_path(ask):
    llm = _LLM({"intent": "filter", "requirements": {"category": ["system"], "features": ["poe"]}})
    j = ask("Which system supports PoE?", llm)
    assert j["route"] == "catalog" and llm.calls > 0
    assert "CONFIRMED" in j["product_statuses"].values()


@pytest.mark.parametrize("message", ["Which systems are compatible with Jetson Nano?",
                                     "Is the NRU-120S compatible with Jetson AGX Xavier 32GB?",
                                     "Does the NRU-120S work with the Jetson AGX Xavier 32GB?",
                                     "Please tell me which systems are compatible with Jetson TX2"])
def test_simple_compatibility_questions_are_unchanged(ask, message):
    j = ask(message)
    assert j["route"] == "compatibility" and j["intent"] == "compatibility"


@pytest.mark.parametrize("message,needle", [
    ("Recommend a system based on Orin NX 16GB with cameras", "cameras"),
    ("Recommend a system based on Orin NX 16GB with 4 cameras", "GMSL, MIPI or PoE"),
    ("Find a system compatible with Jetson Nano with enough memory", "how much memory"),
    ("I need a system based on Jetson Nano with low power", "maximum power"),
    ("Find a compatible system with 15W and 30W power", "two different values"),
    ("Find a compatible system with at least 64GB memory and at most 32GB memory", "minimum memory is larger"),
    ("Recommend a system based on Jetson Nano with PoE or HDMI", "alternatives"),
    ("Recommend a system based on Jetson Nano without PoE", "exclusions"),
    ("Recommend a system based on Orin NX 8GB with PoE", "not in the catalog"),
    ("Recommend a system based on AGX Orin with PoE", "several catalog products"),
    ("Find a system compatible with Jetson Nano that works at 50°C", "coldest or the hottest"),
])
def test_missing_or_conflicting_requirements_ask_first(ask, message, needle):
    j = ask(message)
    assert j["clarification"] and needle in j["answer"] and j["answer"].startswith(CLARIFY)
    assert j["sources"] == [] and j["confidence"]["level"] == "not_applicable"


def test_answering_a_clarification_keeps_the_original_requirements(ask):
    first = "Recommend a system based on Orin NX 16GB with 4 cameras"
    question = ask(first)["answer"]
    j = ask("GMSL", history=[{"role": "user", "content": first}, {"role": "assistant", "content": question}])
    assert j["route"] == "requirements" and not j["clarification"]
    assert "GMSL Camera Inputs >= 4" in j["answer"] and "Based on Jetson Orin NX 16GB" in j["answer"]


def test_wishes_the_catalog_cannot_check_block_confirmation(ask):
    j = ask("Recommend a fanless system based on Jetson AGX Xavier 32GB with PoE and 500GB storage")
    assert j["clarification"] or ("Not checked against the catalog" in j["answer"] and "0 CONFIRMED" in j["answer"])
    j = ask("Recommend a waterproof system based on Jetson AGX Xavier 32GB with PoE")
    assert "waterproof" in j["answer"] and "0 CONFIRMED" in j["answer"]
    assert "CONFIRMED" not in j["product_statuses"].values()


def test_a_different_capacity_is_not_substituted_in_compatibility_lookups(ask):
    j = ask("Which systems are compatible with Orin NX 8GB?")
    assert j["clarification"] and "not in the catalog" in j["answer"] and j["sources"] == []


def test_parser_reads_every_constraint(catalog):
    r = parse(catalog, "I need a system compatible with Jetson AGX Orin 64GB with 32GB memory, max 40W, 5G, "
                       "2 ethernet ports, CAN bus, four MIPI cameras and -25 to 60 °C")
    q = r.query
    assert (q.min_ram_gb, q.max_power_w, q.cellular, q.min_ethernet_ports) == (32, 40, "5G", 2)
    assert (q.min_mipi_inputs, q.min_temp_c_lte, q.max_temp_c_gte, q.features) == (4, -25, 60, ["can_bus"])
    assert [p.name for p in r.references] == ["Jetson AGX Orin 64GB"] and r.unchecked == [] and r.questions == []


def test_routing_words_are_not_mistaken_for_requirements(ask, catalog):
    """Regression: "based" was once reported as an unchecked wish, which blocked every CONFIRMED result."""
    for q in ("Recommend a system based on Orin NX 16GB with 4 GMSL inputs.",
              "Find an industrial system that fits with Jetson Nano and has HDMI"):
        assert parse(catalog, q).unchecked == [], q
    j = ask("Recommend an industrial system based on Jetson AGX Xavier 32GB with PoE")
    assert status_of(j, "NRU-120S") == "CONFIRMED"


@pytest.mark.parametrize("message", ["Which systems are compatible with Jetson TX2 NX?",
                                     "Recommend a system based on Jetson TX2 NX with PoE"])
def test_a_variant_missing_from_the_catalog_is_not_substituted(ask, message):
    j = ask(message)
    assert j["clarification"] and "not in the catalog" in j["answer"] and j["sources"] == []


@pytest.mark.parametrize("phrase,key,value", [
    ("with CAN", "features", ["can_bus"]), ("with a SIM", "features", ["sim"]), ("with a 4-camera GMSL setup", "min_gmsl_inputs", 4),
    ("with 4-channel GMSL", "min_gmsl_inputs", 4), ("with 32 gigabytes of RAM", "min_ram_gb", 32), ("with 32GB+ memory", "min_ram_gb", 32),
])
def test_alternative_phrasings_are_read_not_dropped(catalog, phrase, key, value):
    q = parse(catalog, f"Recommend a system based on Jetson Nano {phrase}").query
    assert getattr(q, key) == value


@pytest.mark.parametrize("message", [
    "Recommend a system based on Orin NX 16GB with 4 GMSL inputs.",
    "I need a system compatible with Jetson Nano, under 20 watts, operating from -20°C to 60°C",
    "Recommend a system compatible with Jetson Nano and IP67",
])
def test_confirmed_requires_every_line_confirmed(ask, message):
    """A product is CONFIRMED only when no requirement line is UNVERIFIED or NOT MET."""
    j = ask(message)
    for block in j["answer"].split("\n**")[1:]:
        heading, _, body = block.partition("\n")
        if heading.endswith("- CONFIRMED"):
            assert "- UNVERIFIED:" not in body.split("\n\n")[0] and "- NOT MET:" not in body.split("\n\n")[0]
