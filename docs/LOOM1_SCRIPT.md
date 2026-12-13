# Loom 1: full walkthrough of the solution

**Audience:** the Rapidflare team.

**Two lengths in one script.** The brief asks for about 5 minutes.
- Read only the **★** parts: about 5 and a half minutes. **Use this for your submission.**
- Read ★ and ➕ parts: about 9 and a half minutes, if you want to explain everything.

**Show** = what is on screen. **Say** = read aloud.

## Set up before recording

1. VS Code, tabs in this order: `scripts/build_catalog.py`, `backend/app/services/assistant/service.py`,
   `backend/app/services/assistant/answer.py`, `backend/app/services/criteria.py`, `backend/app/services/guardrails.py`,
   `backend/app/api/deps.py`, `backend/app/services/documents.py`.
2. Terminal at the project root, typed but not run:
   `python scripts/build_catalog.py --out $env:TEMP\catalog.xlsx`
3. Excel open on `data/nvidia_product_catalog.xlsx`.
4. Browser on `http://localhost:5173/architecture`, signed in as admin.
5. PDFs open: Jetson Orin NX 16GB and EAC-2100.

---

## ★ 1. Opening (30 s) · Orin NX datasheet

**Show:** the summary line, then the table.

**Say:** "Hi. The task: turn twenty datasheets into an agent that Sales can demo to NVIDIA Marketplace. Look at this.
The summary says 10 to 40 watts. The table says base mode is 10 to 25, and 40 is Super mode. Datasheets are not as
clean as they look. So I set one rule for the whole project: **never state anything you can't point to.** I'll show the
data, the catalog, the agent, the product around it, then what failed and what I'd automate."

## ★ 2. Understanding the datasheets (30 s) · the two PDFs

**Show:** module PDF and system PDF side by side.

**Say:** "There are two kinds of product: NVIDIA modules, and complete partner systems built on them. They share a
layout: title, summary, and a table of spec type, attribute, value. But they describe different things. A module has AI
performance and memory. A system has ports, cameras and temperature. Buyers choose on memory, power, temperature,
performance and interfaces, so those drive the filters. And module figures must never be passed off as system figures."

## ★ 3. The ingestion pipeline (50 s) · `build_catalog.py`, then terminal

**Show:** `extract_pdf`. Run the command. Then scroll to `detect_flags`.

**Say:** "Plain Python with PyMuPDF. No LLM anywhere between PDF and Excel. It reads each table, keeps every value as
written, and records the file and page. Then my most important check: every character after the table header must be
accounted for, or that file fails. Silent data loss is the worst failure.

Twenty PDFs, 486 specification rows, 40 flags, zero failures, in seconds. Flags are rules that catch disagreements:
a summary quoting a Super-mode number, performance with no stated precision, a system that differs from its module."

➕ **Say (20 s):** "It also checks across documents. If a system names a module I don't have a datasheet for, it says
so instead of borrowing numbers from a similar module."

## ★ 4. The catalog (40 s) · Excel

**Show:** **Products**, **Specifications**, **Flags**, **Extraction_Log**, one after another.

**Say:** "Four sheets. Products, one row each. Specifications, one row per value with its source. Flags, the problems.
Log, what happened to each file. Why long and not wide? There are 78 different attributes and most products have only
some. This keeps the source next to every value and survives new attributes. Numbers are parsed only when read, and a
missing value stays missing. It is never zero."

## ★ 5. The agent (60 s) · Architecture page, then code

**Show:** tab **2. Assistant request flow**. Trace with the cursor. Then `answer.py`.

**Say:** "A question passes a guardrail first. Then the model does job one: turn it into structured intent. It is not
allowed to invent product ids or values. Python resolves the names and does the filtering, comparing and checking.
Job two: the model words an answer using only those facts, each with an id. Then the backend verifies: every citation
exists, every number appears in the fact cited. If it fails twice, you get a plain answer built from the catalog.
Compatibility and some requirement questions never call the model at all."

➕ **Show:** `criteria.py`. **Say (25 s):** "Every requirement is met, not met, or unverified. Unverified is the
important one. A datasheet that says nothing about GMSL does not mean zero cameras."

➕ **Show:** `guardrails.py`. **Say (20 s):** "Rule-based screening for prompt injection and requests to make up specs.
It won't catch everything. The stronger protection is that values only come from the catalog."

➕ **Show:** tab **4. Search and retrieval**. **Say (25 s):** "Exact questions use exact filters. Vague descriptions use
keyword search, with a local embedding model if installed. The model is never fed datasheet passages."

## ★ 6. The product around it (30 s) · browser

**Show:** click quickly: **AI Assistant, Catalog, Compare, Recommend, Discover, Compatibility, Digital twin**.

**Say:** "React and TypeScript in front, one FastAPI service behind. Chat for people who ask; catalog, compare and
recommend for people who browse; search, compatibility and a small browser twin of an inspection cell. Only the
assistant needs the model. Everything else keeps working without it."

➕ **Say on each page (60 s in total):**
- "**Catalog:** filters, with unproven matches listed separately."
- "**Compare:** original units, and a warning when two figures can't be compared."
- "**Recommend:** each requirement marked, with the datasheet page."
- "**Discover:** searches inside the datasheet text."
- "**Compatibility:** only what a datasheet states. Silence is not 'incompatible'."
- "**Digital twin:** scripted animation, not Omniverse. The hardware check behind it is real."

## ➕ 7. Admin and multi-company (60 s)

**Show:** **Admin**: Analytics, Documents, AI evaluation, Team & assistant. Then `deps.py`, then `documents.py`.

**Say:** "I built it so a second company can use it. Each organization has its own catalog, documents and users. The
organization comes from the signed-in user's record, never from the request. Passwords are hashed, sessions are in
HttpOnly cookies, and customers who sign up can never make themselves admin.

An admin uploads a PDF, previews what would change, and publishes. The switch is atomic, so customers see the old
catalog or the new one, never half. They can roll back. Analytics show what customers ask and what went unanswered."

## ➕ 8. Testing and honesty about NVIDIA tools (30 s)

**Show:** terminal with test results, then tab **PLANNED integrations**.

**Say:** "285 backend tests and 109 frontend tests pass. An offline evaluation checks retrieval, citations and the
verifier; it does not grade the model. There's an NVIDIA NIM adapter, tested only against a mock. NeMo, Triton and
Omniverse are not integrated, and the diagrams say so."

## ★ 9. What did not work (45 s) · Excel Flags sheet

**Say:** "Now the weak spots.

**Pipeline:** it knows one layout. Another manufacturer's datasheet would fail, loudly, but fail. The conflict rules
are regexes written for these documents. I'd add a profile per layout.

**Catalog:** good for code, poor for a human. I'd add a wide sheet with key specs as typed columns. Spec ids are
positional, so they change on rebuild.

**Agent:** some model answers took about 45 seconds in testing, and the free tier rate-limits. Some fail verification
and come out plainer. And it checks numbers, not phrasing: once it said one module had 'less performance' when the two
figures weren't comparable."

## ★ 10. What I'd automate, and close (40 s) · Admin Documents tab

**Say:** "For a hundred companies: upload PDFs, detect the layout, and for a new one let an LLM **offline** propose the
mapping, which a person approves once. After that it is deterministic again. Then diff every datasheet revision before
publishing, generate test questions from the catalog, and turn unanswered questions into a list of data gaps.

I used AI heavily to write and review the code, and kept it out of the pipeline. Turning datasheets into something an
agent can trust is the part I enjoyed most. Thanks for watching."

---

## Likely follow-up questions

| Question | Short answer |
|---|---|
| Why not just RAG over the PDFs? | Spec questions need exact values and filters; passages are where wrong numbers come from |
| Why a web app, not ChatGPT with files? | So the checks are code I can test |
| How do you know the catalog is right? | Completeness check, tests, source pages. No full human review of all 486 rows is recorded |
| What can't it read? | Diagrams and images |
| What would you do with one more week? | Wide catalog sheet, a second datasheet layout, a live evaluation against the model |
