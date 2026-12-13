"""The diagrams embedded in ARCHITECTURE.md must match their .mmd sources."""
import importlib.util
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
spec = importlib.util.spec_from_file_location("embed_diagrams", ROOT / "scripts" / "embed_diagrams.py")
embed = importlib.util.module_from_spec(spec)
spec.loader.exec_module(embed)


def test_embedded_diagrams_are_current(capsys):
    assert embed.main(["--check"]) == 0, capsys.readouterr().out


def test_every_main_diagram_is_embedded_in_the_architecture_document():
    text = (ROOT / "docs" / "ARCHITECTURE.md").read_text(encoding="utf-8")
    embedded = set(re.findall(r"<!-- diagram:([\w.-]+\.mmd) -->", text))
    sources = {p.name for p in embed.DIAGRAMS.glob("*.mmd") if not p.name.startswith("12-")}   # 12 belongs to NVIDIA.md
    assert embedded == sources
    assert text.count("```mermaid") == len(embedded)


def test_stale_sections_are_replaced_and_surrounding_text_is_kept():
    stale = "before\n<!-- diagram:07-sign-in.mmd -->\nold\n<!-- /diagram -->\nafter\n"
    out = embed.render(stale)
    assert out.startswith("before\n") and out.endswith("after\n") and "old" not in out and "sequenceDiagram" in out
    assert embed.render(out) == out
