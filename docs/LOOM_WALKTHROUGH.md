# Loom walkthrough

About 9 minutes. Diagrams are at `/architecture` in the app (source files in [diagrams/](diagrams/README.md)). Lines in
quotes are suggested speech; rewrite them in your own voice.

## Before recording

1. Start both servers (see the README) and open `http://localhost:5173`.
2. Create an admin, and a second company to show isolation:
   ```bash
   python scripts/manage.py create-user nvidia admin@example.com --role admin
   python scripts/manage.py create-org acme "Acme Robotics"
   python scripts/manage.py create-user acme admin@acme.example --role admin
   ```
3. Ask one assistant question first, to confirm the model responds. Leave 30 s between questions on a free tier.
4. Open tabs: assistant, discover, architecture, admin. Hide `.env` files and any keys from the screen.

## 0:00 - The problem (30 s)

Screen: assistant page.

> "Engineers choosing an edge AI module dig through datasheets where the units look alike but aren't: INT8 TOPS,
> FP4 TFLOPS, sparse or dense. A chatbot that guesses is worse than no chatbot. This platform answers from a
> validated catalog and shows the datasheet page behind every number."

## 0:30 - One question, live (75 s)

Ask: **How much memory does the Jetson Orin NX 16GB have?** Point at the progress steps, click the citation, open
"How this was answered".

> "Those progress steps are real pipeline stages. The citation opens the actual PDF page. Down here is the
> confidence with its reasons, and the model calls and time."

Then ask: **Is the NRU-120S compatible with Jetson AGX Xavier 32GB?**

> "This one used no model at all. It reads what the system's datasheet states. If a datasheet doesn't say, the
> answer is 'not stated', never 'incompatible'."

## 1:45 - Architecture: user to backend (60 s)

Diagram 1.

> "A React and TypeScript front end, one FastAPI service. The browser only talks to `/api`, so no keys reach it.
> Behind the API, product logic is deterministic Python over Excel catalogs. Accounts, document versions and
> analytics are in SQLite. The only external service is the model: Groq today, with an NVIDIA NIM adapter I've
> tested against mocks but not against a live endpoint."

## 2:45 - The request flow (100 s)

Diagram 2. Trace it with the cursor.

> "First a guardrail screen. Then the model's first job: turn the question into structured intent, as JSON that's
> validated. It never gets to supply a product id or a value. Python resolves the names and does the filtering or
> comparison, and builds a list of facts, each with an id.
>
> Second model job: word an answer using only those facts. Then the backend checks it: every cited id exists, every
> number appears in the fact cited in the same sentence. If it fails twice, you get a plain answer built from
> catalog values. A real trade-off: in recorded runs, some answers fell back and read less smoothly. I chose
> traceability over polish."

## 4:25 - Search and retrieval (70 s)

Diagram 4, then the Discover page: search **rugged system with vibration rating**.

> "There are two kinds of retrieval. Exact requirements go through a criteria engine that returns met, not met, or
> unverified. Vague descriptions go through BM25 keyword search, plus a local embedding model if it's installed.
> To be precise about it: the model is not fed datasheet passages. This is grounded generation over structured
> rows, not document RAG. I made that choice because passages are where wrong numbers come from."

## 5:35 - Data pipeline and multi-company (90 s)

Diagram 3, then 5. Sign in as the Acme admin and show the empty catalog; optionally upload one datasheet and
preview the publish.

> "An admin uploads a PDF. Extraction is plain Python, no model, and every specification keeps its page. Nothing is
> live until they publish, and publishing shows what would be added or removed and can be rolled back.
>
> Acme sees none of NVIDIA's data. The company comes from the signed-in user's record, never from the request, and
> one dependency feeds every catalog route."

## 7:05 - Analytics, evaluation, digital twin (75 s)

Sign in as the NVIDIA admin: Analytics, then AI evaluation. Then `/twin`: run it, check hardware.

> "Analytics come only from recorded events. The evaluation runs offline on a small golden set, so it measures
> retrieval, citations and the verifier, not how good the model is.
>
> The digital twin is a browser simulation, not Omniverse. What's real is this: the cell design becomes catalog
> requirements, and you get the systems that actually meet them."

## 8:20 - Limits and next steps (40 s)

> "What I'd do next: extractors for other manufacturers' datasheet layouts, since today's handles one; a live
> evaluation against the model; a deployment setup with PostgreSQL once it's more than one server."

## If you are asked

| Question | Honest answer |
|---|---|
| How do you prevent hallucinations? | Values only from catalog rows, model wording verified per sentence, fallback to catalog values. Prose without numbers is not verified |
| Is this RAG? | Structured retrieval drives answers. Hybrid search exists for discovery. Passages are not sent to the model |
| Why Excel, not a database? | It was the validated source of truth, is human-reviewable, and fits in memory at this size |
| Would it scale? | Not as is: in-memory catalogs, linear passage scoring, SQLite, in-process jobs. No load test was run |
| Is NIM integrated? | An adapter exists and passes mock tests. Never run against a live NIM endpoint |
| How good is it? | Offline checks pass on a small set, with attack examples written alongside the rules. No live accuracy figure |
| How would another company onboard? | Accounts and isolation exist. Their datasheets likely need a new extractor, and prompts still mention Jetson/IGX |
| What breaks if Groq is down? | Only the assistant; it returns a clear error. Catalog, comparison, search and recommendation keep working |

## Say it accurately

| Avoid | Say instead |
|---|---|
| "Never hallucinates" | "Figures are checked against cited catalog facts" |
| "RAG over all datasheets" | "Grounded on structured specifications, with hybrid search for discovery" |
| "Integrated with NVIDIA NIM and Omniverse" | "NIM adapter, mock-tested; a browser twin, not Omniverse" |
| "Production-ready" or "enterprise-grade" | "A working platform with tenant isolation; not deployed or load-tested" |
