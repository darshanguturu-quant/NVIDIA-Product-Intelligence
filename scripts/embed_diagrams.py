"""Copy docs/diagrams/*.mmd into the marked sections of Markdown documents, so GitHub and editor previews show them.

    python scripts/embed_diagrams.py            # rewrite the marked sections
    python scripts/embed_diagrams.py --check    # exit 1 if any section is out of date (used by the tests)

The .mmd files are the source. In a document, each diagram is a section between these two lines:

    <!-- diagram:NAME.mmd -->
    <!-- /diagram -->

Everything outside the markers is left untouched.
"""
from __future__ import annotations

import argparse
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DIAGRAMS = ROOT / "docs" / "diagrams"
DOCUMENTS = [ROOT / "docs" / "ARCHITECTURE.md"]
SECTION = re.compile(r"<!-- diagram:(?P<name>[\w.-]+\.mmd) -->\n.*?<!-- /diagram -->", re.S)


def block(name: str) -> str:
    source = DIAGRAMS / name
    if not source.is_file():
        raise SystemExit(f"error: {source.relative_to(ROOT)} does not exist")
    code = source.read_text(encoding="utf-8").strip("\n")
    return (f"<!-- diagram:{name} -->\n"
            f"<!-- Generated from diagrams/{name}: edit that file, then run scripts/embed_diagrams.py -->\n"
            f"```mermaid\n{code}\n```\n"
            f"<!-- /diagram -->")


def render(text: str) -> str:
    opened = len(re.findall(r"<!-- diagram:", text))
    result, replaced = SECTION.subn(lambda m: block(m["name"]), text)
    if opened != replaced:
        raise SystemExit("error: a '<!-- diagram:... -->' marker has no matching '<!-- /diagram -->'")
    return result


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--check", action="store_true", help="report stale sections without writing")
    args = parser.parse_args(argv)
    stale = []
    for doc in DOCUMENTS:
        raw = doc.read_bytes().decode("utf-8")
        newline = "\r\n" if "\r\n" in raw else "\n"
        current = raw.replace("\r\n", "\n")
        updated = render(current)
        if updated != current:
            stale.append(doc.relative_to(ROOT).as_posix())
            if not args.check:
                doc.write_bytes(updated.replace("\n", newline).encode("utf-8"))
    if args.check and stale:
        print("out of date: " + ", ".join(stale) + " - run: python scripts/embed_diagrams.py")
        return 1
    print(("updated: " + ", ".join(stale)) if stale else "diagrams are up to date")
    return 0


if __name__ == "__main__":
    sys.exit(main())
