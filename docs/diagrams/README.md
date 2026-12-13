# Architecture diagrams

Each `.mmd` file here is the source of its diagram. The app's `/architecture` page renders these files, and
the Mermaid VS Code extension previews them (open a file, then run its preview command).

**Reading them**

| Mark | Meaning |
|---|---|
| Plain box, solid arrow | Implemented |
| Dashed arrow | Optional path, rollback, or (in the planned diagram) not built |
| Long-dashed box, labelled `PLANNED` | Not built |
| Short-dashed box, labelled "mock only" | Implemented, never verified against the real service |

## Edit, regenerate, preview

Run the commands from the project root.

1. Edit the `.mmd` file in this folder. Never edit the copy inside `ARCHITECTURE.md`.
2. Copy it into the document: `python scripts/embed_diagrams.py`
3. Check nothing is stale: `python scripts/embed_diagrams.py --check`, then `python -m pytest tests/test_docs_diagrams.py`
4. Preview in VS Code: open `docs/ARCHITECTURE.md` and press `Ctrl+Shift+V`. Saved changes refresh by themselves.
5. Preview in the app: start the frontend (`npm run dev` in `frontend/`) and open `http://localhost:5173/architecture`.
   It reads the `.mmd` files directly, so step 2 is not needed for the app.

**If the VS Code preview shows blank space where a diagram should be**, disable the extension *Markdown Preview
Mermaid Support* (`bierner.markdown-mermaid`) for this workspace: Extensions view, gear icon on the extension,
**Disable (Workspace)**, then **Developer: Reload Window**. VS Code already renders Mermaid (tested on 1.150),
and with both installed every diagram was drawn at zero size. An open tab shows code, not drawings; only the
preview draws.

## Rules

- The frontmatter `title` is the tab name in the app. The number in the file name sets the order.
- A new `.mmd` file appears in the app without any code change.
- [ARCHITECTURE.md](../ARCHITECTURE.md) shows copies, so GitHub and Markdown preview can draw them. Never edit the
  copies: run `python scripts/embed_diagrams.py` from the project root after changing a `.mmd` file. A test fails if
  they differ.
- To embed a new diagram, add `<!-- diagram:NAME.mmd -->` and `<!-- /diagram -->` lines where it should appear.
- Run `npm run test` in `frontend/` after editing: every file is parsed.
