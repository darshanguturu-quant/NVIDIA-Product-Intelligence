import { Search } from "lucide-react";
import { useState, type FormEvent } from "react";
import { CategoryBadge, ProductLink, SourceChip } from "@/components/product/parts";
import { Badge, Button, EmptyState, ErrorBanner, PageHeader, Spinner } from "@/components/ui";
import { api, asApiError, type ApiError } from "@/services/api";
import type { Category, HybridSearchResponse, Requirements } from "@/types/api";

const EXAMPLES = ["rugged system with vibration rating", "PoE ports for network cameras", "5G cellular connectivity"];

export default function DiscoverPage() {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<Category | "">("");
  const [minRam, setMinRam] = useState("");
  const [data, setData] = useState<HybridSearchResponse | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [busy, setBusy] = useState(false);
  const run = async (q: string) => {
    if (!q.trim()) return;
    const req: Requirements = {};
    if (category) req.category = [category];
    if (minRam) req.min_ram_gb = Number(minRam);
    setBusy(true); setError(null);
    try { setData(await api.hybridSearch(q.trim(), Object.keys(req).length ? req : undefined)); }
    catch (e) { setError(asApiError(e)); setData(null); }
    finally { setBusy(false); }
  };
  const submit = (e: FormEvent) => { e.preventDefault(); void run(query); };
  return (
    <>
      <PageHeader eyebrow="Discover" title="Product discovery" subtitle="Describe what you are looking for. Search covers catalog rows and datasheet text; filters are checked against catalog values." />
      <form onSubmit={submit} className="surface mb-6 grid gap-3 p-4 sm:grid-cols-[1fr_auto_auto_auto] sm:items-end">
        <label className="block"><span className="label">What do you need?</span><input className="input" value={query} onChange={(e) => setQuery(e.target.value)} maxLength={300} placeholder="e.g. industrial system for four cameras" /></label>
        <label className="block"><span className="label">Category</span>
          <select className="input" value={category} onChange={(e) => setCategory(e.target.value as Category | "")}>
            <option value="">Any</option><option value="module">Module</option><option value="developer_kit">Developer kit</option><option value="board_kit">Board kit</option><option value="system">System</option>
          </select></label>
        <label className="block"><span className="label">Min. memory (GB)</span><input className="input num sm:w-32" type="number" min={0} value={minRam} onChange={(e) => setMinRam(e.target.value)} /></label>
        <Button type="submit" variant="primary" disabled={busy}>{busy ? <Spinner className="h-4 w-4 text-accent-on" /> : <Search className="h-4 w-4" />}Search</Button>
      </form>
      {!data && !error && <div className="flex flex-wrap gap-2">{EXAMPLES.map((x) => <Button key={x} size="sm" onClick={() => { setQuery(x); void run(x); }}>{x}</Button>)}</div>}
      {error && <ErrorBanner error={error} onRetry={() => void run(query)} />}
      {data && (
        <section aria-label="Search results" className="space-y-4">
          <p className="text-xs text-muted">{data.hits.length} result(s) · {data.mode === "keyword" ? "keyword ranking" : "keyword and semantic ranking"}
            {data.excluded_by_requirements > 0 && ` · ${data.excluded_by_requirements} excluded by your filters`}. A search match is not a confirmed recommendation.</p>
          {data.hits.length === 0 && <EmptyState title="Nothing matched">Try different wording or remove a filter.</EmptyState>}
          {data.hits.map((h) => (
            <article key={h.product.product_id} className="surface space-y-3 p-5">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base"><ProductLink p={h.product} /></h2><CategoryBadge p={h.product} />
                {h.matched_by.map((m) => <Badge key={m}>{m} match</Badge>)}
                {h.unverified.map((u) => <Badge key={u} tone="amber">Unverified: {u}</Badge>)}
              </div>
              {h.matches.length > 0 && <ul className="space-y-1 text-sm">{h.matches.map((s) => <li key={s.spec_id} className="flex flex-wrap items-center gap-2"><span className="text-muted">{s.attribute}:</span><span className="num font-medium">{s.value ?? "Not in catalog"}</span><SourceChip productId={h.product.product_id} source={s.source} compact /></li>)}</ul>}
              {h.passages.map((p, i) => <blockquote key={i} className="border-l-2 border-line pl-3 text-xs leading-relaxed text-subtle">{p.text}… <SourceChip productId={h.product.product_id} source={p} compact /></blockquote>)}
            </article>
          ))}
        </section>
      )}
    </>
  );
}
