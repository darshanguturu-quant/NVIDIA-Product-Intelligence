import { Lightbulb, Sparkles } from "lucide-react";
import { useState } from "react";
import { AssistantMessage } from "@/components/chat/AssistantMessage";
import { RecommendationCard } from "@/components/product/RecommendationCard";
import { Badge, Button, EmptyState, ErrorBanner, PageHeader, Skeleton, Spinner } from "@/components/ui";
import { CheckPill } from "@/components/ui/Pill";
import { useAsync } from "@/hooks/useAsync";
import { CATEGORIES, CATEGORY_LABEL, METRIC_LABEL } from "@/lib/format";
import { ApiError, api, asApiError } from "@/services/api";
import type { AiMetric, Category, ChatResponse, RecommendResponse, Requirements } from "@/types/api";

interface Form {
  categories: Category[]; platform: string; aiMetric: "" | AiMetric; minAi: string; mode: "any" | "base" | "super";
  minRam: string; maxPower: string; tempDown: string; features: string[]; cellular: string;
  gmsl: string; mipi: string; eth: string; lifecycle: string;
}
const EMPTY: Form = { categories: [], platform: "", aiMetric: "", minAi: "", mode: "any", minRam: "", maxPower: "", tempDown: "", features: [], cellular: "", gmsl: "", mipi: "", eth: "", lifecycle: "" };
const n = (s: string) => (s.trim() === "" || !Number.isFinite(Number(s)) ? undefined : Number(s));
const NUMERIC_FIELDS = [["minAi", "Min. AI performance"], ["minRam", "Min. memory"], ["maxPower", "Max. power"], ["tempDown", "Operates down to"],
  ["gmsl", "GMSL camera inputs"], ["mipi", "MIPI camera inputs"], ["eth", "Ethernet ports"]] as const;
const s = (v: number | undefined) => (v === undefined ? "" : String(v));

export function formToReq(f: Form, extra: Requirements = {}): Requirements {
  const r: Requirements = { ...extra };
  if (f.categories.length) r.category = f.categories;
  if (f.platform) r.platform = f.platform;
  if (f.lifecycle) r.lifecycle = f.lifecycle;
  if (f.aiMetric && n(f.minAi) !== undefined) { r.ai_metric = f.aiMetric; r.min_ai_performance = n(f.minAi); }
  if (f.mode !== "any") r.mode = f.mode;
  if (n(f.minRam) !== undefined) r.min_ram_gb = n(f.minRam);
  if (n(f.maxPower) !== undefined) r.max_power_w = n(f.maxPower);
  if (n(f.tempDown) !== undefined) r.min_temp_c_lte = n(f.tempDown);
  if (f.features.length) r.features = f.features;
  if (f.cellular) r.cellular = f.cellular;
  if (n(f.gmsl) !== undefined) r.min_gmsl_inputs = n(f.gmsl);
  if (n(f.mipi) !== undefined) r.min_mipi_inputs = n(f.mipi);
  if (n(f.eth) !== undefined) r.min_ethernet_ports = n(f.eth);
  return r;
}
/** Constraints the form has no field for. They are kept (and shown as removable chips) so the form never searches more broadly than the assistant did. */
const EXTRA_KEYS = ["max_ai_performance", "max_ram_gb", "max_temp_c_gte", "min_temp_c_lt", "ai_precision", "ai_sparsity", "manufacturer"] as const;
export function extraOf(r: Requirements): Requirements {
  const out: Record<string, unknown> = {};
  for (const k of EXTRA_KEYS) if (r[k] !== undefined) out[k] = r[k];
  return out as Requirements;
}
/** Requirements extracted by the assistant are shown in the form so the user can see and edit exactly what was searched. */
export function reqToForm(r: Requirements): Form {
  return {
    ...EMPTY, categories: r.category ?? [], platform: r.platform ?? "", lifecycle: r.lifecycle ?? "", aiMetric: r.ai_metric ?? "", minAi: s(r.min_ai_performance),
    mode: r.mode ?? "any", minRam: s(r.min_ram_gb), maxPower: s(r.max_power_w), tempDown: s(r.min_temp_c_lte), features: r.features ?? [],
    cellular: r.cellular ?? "", gmsl: s(r.min_gmsl_inputs), mipi: s(r.min_mipi_inputs), eth: s(r.min_ethernet_ports),
  };
}
const hasReq = (r: Requirements | undefined): r is Requirements => !!r && Object.keys(r).filter((k) => k !== "mode").length > 0;

const EXAMPLES = ["Industrial edge AI system with four GMSL2 camera inputs", "Fanless system that works at -20°C with PoE and CAN bus", "Jetson module with at least 32 GB memory under 40 W"];

export default function RecommendPage() {
  const [nl, setNl] = useState("");
  const [form, setForm] = useState<Form>(EMPTY);
  const [extra, setExtra] = useState<Requirements>({});
  const [busy, setBusy] = useState<"nl" | "form" | null>(null);
  const [result, setResult] = useState<RecommendResponse | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [aiError, setAiError] = useState<ApiError | null>(null);
  const [aiAnswer, setAiAnswer] = useState<ChatResponse | null>(null);
  const [aiNote, setAiNote] = useState<string | null>(null);
  const meta = useAsync((sg) => api.meta(sg), []);
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm((x) => ({ ...x, [k]: v }));

  const run = async (req: Requirements, from: "nl" | "form") => {
    setBusy(from); setError(null);
    try { setResult(await api.recommend(req)); } catch (e) { setError(asApiError(e)); setResult(null); } finally { setBusy(null); }
  };
  const submitForm = () => { setAiAnswer(null); setAiNote(null); const r = formToReq(form, extra); if (!hasReq(r)) { setResult(null); setError(new ApiError(422, "NO_REQUIREMENTS", "Provide at least one requirement.")); return; } run(r, "form"); };

  const askAi = async () => {
    if (!nl.trim()) return;
    setBusy("nl"); setAiError(null); setAiAnswer(null); setAiNote(null); setError(null); setResult(null);
    try {
      const r = await api.chat(nl.trim(), []);
      setAiAnswer(r);
      const req = r.understanding.requirements as Requirements | undefined;
      // "rank" questions (e.g. highest AI performance) are answered by the assistant only: running the requirements through
      // the recommender would list every module as a "match" without ranking it.
      if (hasReq(req) && ["recommend", "filter"].includes(r.intent)) {
        setForm(reqToForm(req)); setExtra(extraOf(req));
        await run(req, "nl");
      } else if (r.route !== "requirements") setAiNote(   // the requirements route already lists every check itself
        "The assistant answered, but this wasn't a requirements search (or no requirements could be extracted), so no recommendation list was generated. Describe what you need, or use the form below.");
    } catch (e) { setAiError(asApiError(e)); } finally { setBusy((b) => (b === "nl" ? null : b)); }
  };

  const chk = <T extends string>(arr: T[], v: T) => (arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);
  const full = result?.recommendations.filter((r) => r.fit === "FULL_MATCH") ?? [];
  const ignored = NUMERIC_FIELDS.filter(([k]) => form[k].trim() !== "" && n(form[k]) === undefined).map(([, label]) => label);
  return (
    <>
      <PageHeader eyebrow="Recommend" title="Product recommendations" subtitle="Describe what you need. Each product is checked against the catalog: confirmed, unverifiable from the catalog, or not met — with the datasheet evidence." />
      <section className="surface relative mb-6 overflow-hidden p-6 sm:p-7">
        <div aria-hidden className="aurora pointer-events-none absolute inset-x-0 top-0 h-36" />
        <label htmlFor="nl" className="relative mb-3 flex items-center gap-2 text-sm font-semibold"><Sparkles className="h-4 w-4 text-accent-strong" />Describe your requirements</label>
        <textarea id="nl" className="input relative min-h-[5.5rem] text-[15px]" maxLength={1000} placeholder="e.g. A rugged fanless edge AI system with four GMSL2 cameras that works at -20°C" value={nl} onChange={(e) => setNl(e.target.value)} />
        <div className="relative mt-4 flex flex-wrap items-center gap-2">
          <Button variant="primary" onClick={askAi} disabled={busy !== null || !nl.trim()}>{busy === "nl" ? <Spinner className="h-4 w-4 text-accent-on" /> : <Sparkles className="h-4 w-4" />}Find products</Button>
          {EXAMPLES.map((x) => <button key={x} onClick={() => setNl(x)} className="rounded-full border border-line bg-surface px-3 py-1.5 text-xs text-muted transition hover:border-accent/60 hover:bg-accent-soft hover:text-accent-strong">{x}</button>)}
        </div>
        {aiError && (
          <div className="relative mt-4" role="status">
            <ErrorBanner error={aiError} title={aiError.code === "LLM_RATE_LIMITED" ? "AI rate limit reached" : aiError.isLlmError ? "The AI assistant is unavailable" : undefined}>
              <p className="mt-1 text-sm">{aiError.retryAfter ? `Retry in about ${Math.ceil(aiError.retryAfter)}s. ` : ""}You can still get recommendations with the requirement form below — it does not use the AI service.</p>
            </ErrorBanner>
          </div>
        )}
        {aiNote && <p className="relative mt-4 rounded-xl border border-warn-line bg-warn-soft p-3.5 text-sm">{aiNote}</p>}
      </section>

      {aiAnswer && <section className="surface animate-fade-up mb-6 p-6" aria-label="Assistant summary"><h2 className="label flex items-center gap-2"><Lightbulb className="h-3.5 w-3.5" />Assistant summary</h2><AssistantMessage id="rec" r={aiAnswer} onSend={(t) => setNl((prev) => (aiAnswer.clarification ? `${prev} ${t}` : t))} /></section>}

      <section className="surface mb-10 p-6" aria-label="Requirement form">
        <div className="mb-5 flex items-center justify-between"><h2 className="text-lg font-semibold">Requirements</h2>{(JSON.stringify(form) !== JSON.stringify(EMPTY) || Object.keys(extra).length > 0) && <Button size="sm" variant="ghost" onClick={() => { setForm(EMPTY); setExtra({}); }}>Reset</Button>}</div>
        <div className="grid gap-x-4 gap-y-5 sm:grid-cols-2 lg:grid-cols-4">
          <fieldset className="sm:col-span-2 lg:col-span-4"><legend className="label">Category</legend><div className="flex flex-wrap gap-2">{CATEGORIES.map((c) => <CheckPill key={c} checked={form.categories.includes(c)} onChange={() => set("categories", chk(form.categories, c))}>{CATEGORY_LABEL[c]}</CheckPill>)}</div></fieldset>
          <label><span className="label">Platform</span><select className="input" value={form.platform} onChange={(e) => set("platform", e.target.value)}><option value="">Any</option>{meta.data?.platforms.map((p) => <option key={p}>{p}</option>)}</select></label>
          <label><span className="label">AI metric</span><select className="input" value={form.aiMetric} onChange={(e) => set("aiMetric", e.target.value as Form["aiMetric"])}><option value="">—</option>{Object.entries(METRIC_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
          <label><span className="label">Min. AI performance</span><input className="input num" inputMode="decimal" value={form.minAi} onChange={(e) => set("minAi", e.target.value)} /></label>
          <label><span className="label">Mode</span><select className="input" value={form.mode} onChange={(e) => set("mode", e.target.value as Form["mode"])}><option value="any">Base or Super</option><option value="base">Base</option><option value="super">Super only</option></select></label>
          <label><span className="label">Min. memory (GB)</span><input className="input num" inputMode="decimal" value={form.minRam} onChange={(e) => set("minRam", e.target.value)} /></label>
          <label><span className="label">Max. power (W)</span><input className="input num" inputMode="decimal" value={form.maxPower} onChange={(e) => set("maxPower", e.target.value)} /></label>
          <label><span className="label">Operates down to (°C)</span><input className="input num" inputMode="decimal" placeholder="-20" value={form.tempDown} onChange={(e) => set("tempDown", e.target.value)} /></label>
          <label><span className="label">Lifecycle</span><select className="input" value={form.lifecycle} onChange={(e) => set("lifecycle", e.target.value)}><option value="">Any</option>{meta.data?.lifecycles.map((p) => <option key={p}>{p}</option>)}</select></label>
          <label><span className="label">GMSL camera inputs ≥</span><input className="input num" inputMode="numeric" value={form.gmsl} onChange={(e) => set("gmsl", e.target.value)} /></label>
          <label><span className="label">MIPI camera inputs ≥</span><input className="input num" inputMode="numeric" value={form.mipi} onChange={(e) => set("mipi", e.target.value)} /></label>
          <label><span className="label">Ethernet ports ≥</span><input className="input num" inputMode="numeric" value={form.eth} onChange={(e) => set("eth", e.target.value)} /></label>
          <label><span className="label">Cellular</span><select className="input" value={form.cellular} onChange={(e) => set("cellular", e.target.value)}><option value="">Not required</option><option value="any">Any</option>{meta.data?.cellular.map((c) => <option key={c}>{c}</option>)}</select></label>
          <fieldset className="sm:col-span-2 lg:col-span-4"><legend className="label">Required features</legend><div className="flex flex-wrap gap-2">{Object.entries(meta.data?.features ?? {}).map(([k, v]) => <CheckPill key={k} checked={form.features.includes(k)} onChange={() => set("features", chk(form.features, k))}>{v}</CheckPill>)}</div></fieldset>
        </div>
        {Object.keys(extra).length > 0 && (
          <div className="mt-5 rounded-xl border border-line bg-sunken p-3.5" aria-label="Constraints from the assistant">
            <p className="label">Also applied from your description (no form field)</p>
            <div className="flex flex-wrap gap-1.5">
              {Object.entries(extra).map(([k, v]) => (
                <button key={k} type="button" onClick={() => setExtra((x) => { const n = { ...x }; delete (n as Record<string, unknown>)[k]; return n; })} title="Remove this constraint"
                  className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-2.5 py-1 text-2xs font-medium text-muted transition hover:border-danger-line hover:text-danger">{k} = {Array.isArray(v) ? v.join(", ") : String(v)} ×</button>
              ))}
            </div>
          </div>
        )}
        {(form.minAi && !form.aiMetric) && <p role="note" className="mt-4 text-xs text-warn">Choose an AI metric - a minimum value is ignored without one (TOPS, FP4 TFLOPS and FP32 TFLOPS are never converted).</p>}
        {(form.aiMetric && !form.minAi) && <p role="note" className="mt-4 text-xs text-warn">Enter a minimum AI performance value for the selected metric to apply it.</p>}
        {ignored.length > 0 && <p role="note" className="mt-4 text-xs text-warn">Not applied - enter a number only (no units): {ignored.join(", ")}.</p>}
        <div className="mt-6 flex items-center gap-3"><Button variant="dark" onClick={submitForm} disabled={busy !== null}>{busy === "form" && <Spinner className="h-4 w-4 text-on-inverse" />}Recommend from requirements</Button><span className="text-xs text-subtle">Works without the AI service.</span></div>
      </section>

      {error && <ErrorBanner error={error} />}
      {busy && !result && <div aria-busy="true" aria-label="Finding products" className="space-y-4">{[0, 1].map((i) => <div key={i} className="surface space-y-3 p-6"><Skeleton className="h-8 w-1/3" /><Skeleton className="h-24" /></div>)}</div>}
      {result && (
        <section aria-label="Recommendations" className="space-y-5">
          <ol aria-label="How these results were reached" className="grid gap-2 sm:grid-cols-4">
            {[["Requirements", result.requirements_applied.length], ["Products checked", result.evaluated],
              ["Confirmed", full.length], ["Need verification or miss", result.recommendations.length - full.length]].map(([label, n], i) => (
              <li key={label} className="surface p-3"><p className="label">{i + 1}. {label}</p><p className="num text-xl font-semibold">{n}</p></li>
            ))}
          </ol>
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="text-2xl font-semibold">Results</h2><Badge tone={full.length ? "green" : "amber"}>{full.length} confirmed match{full.length === 1 ? "" : "es"}</Badge>
            <span className="text-xs text-subtle">from {result.evaluated} products</span>
          </div>
          <div className="flex flex-wrap gap-1.5" aria-label="Requirements applied">{result.requirements_applied.map((r) => <Badge key={r} tone="dark">{r}</Badge>)}</div>
          {result.recommendations.length === 0 && <EmptyState title="No products to recommend">Nothing in the catalog meets or partially meets these requirements. Try relaxing one.</EmptyState>}
          {full.length === 0 && result.recommendations.length > 0 && <p className="rounded-xl border border-warn-line bg-warn-soft p-4 text-sm">No product is fully confirmed by the catalog. The candidates below need verification or miss a requirement.</p>}
          <div className="stagger space-y-5">{result.recommendations.map((r) => <RecommendationCard key={r.product.product_id} rec={r} />)}</div>
          <ul className="space-y-1 text-xs text-subtle">{result.notes.map((x) => <li key={x}>{x}</li>)}</ul>
        </section>
      )}
    </>
  );
}
