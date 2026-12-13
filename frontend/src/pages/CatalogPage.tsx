import { Filter, Search, SearchX, X } from "lucide-react";
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ProductCard } from "@/components/product/ProductCard";
import { Badge, Button, EmptyState, ErrorBanner, PageHeader, Skeleton } from "@/components/ui";
import { CheckPill } from "@/components/ui/Pill";
import { useAsync, useDebounced } from "@/hooks/useAsync";
import { CATEGORIES, CATEGORY_LABEL, METRIC_LABEL } from "@/lib/format";
import { api } from "@/services/api";
import type { AiMetric, Category, ProductQueryParams } from "@/types/api";

interface Filters {
  q: string; categories: Category[]; platform: string; lifecycle: string; aiMetric: "" | AiMetric; minAi: string;
  mode: "any" | "base" | "super"; minRam: string; maxPower: string; tempDown: string;
  sort: NonNullable<ProductQueryParams["sort"]>; order: "asc" | "desc"; includeUnverified: boolean;
}
export const EMPTY_FILTERS: Filters = {
  q: "", categories: [], platform: "", lifecycle: "", aiMetric: "", minAi: "", mode: "any", minRam: "", maxPower: "",
  tempDown: "", sort: "name", order: "asc", includeUnverified: false,
};
const num = (s: string) => (s.trim() === "" || !Number.isFinite(Number(s)) ? undefined : Number(s));
const NUMERIC_FIELDS = [["minAi", "Minimum AI performance"], ["minRam", "Min. memory"], ["maxPower", "Max. power"], ["tempDown", "Operates down to"]] as const;

export function toParams(f: Filters): ProductQueryParams {
  const minAi = num(f.minAi);
  return {
    q: f.q.trim() || undefined, category: f.categories, platform: f.platform || undefined, lifecycle: f.lifecycle || undefined,
    ai_metric: f.aiMetric && minAi !== undefined ? f.aiMetric : undefined, min_ai_performance: f.aiMetric ? minAi : undefined,
    mode: f.mode !== "any" ? f.mode : undefined, min_ram_gb: num(f.minRam), max_power_w: num(f.maxPower),
    min_temp_c_lte: num(f.tempDown), sort: f.sort, order: f.order, include_unverified: f.includeUnverified || undefined,
  };
}
const activeCount = (f: Filters) => [f.q, f.categories.length, f.platform, f.lifecycle, f.minAi && f.aiMetric, f.minRam, f.maxPower, f.tempDown].filter(Boolean).length;

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="block"><span className="label">{label}</span>{children}</label>;
}

export default function CatalogPage() {
  const [f, setF] = useState<Filters>(EMPTY_FILTERS);
  const [open, setOpen] = useState(false);
  const set = <K extends keyof Filters>(k: K, v: Filters[K]) =>
    setF((s) => {
      const next = { ...s, [k]: v };
      // typing a search switches to relevance order; clearing it restores name order (unless the user chose another sort)
      if (k === "q") { if ((v as string).trim() && s.sort === "name") next.sort = "relevance"; else if (!(v as string).trim() && s.sort === "relevance") next.sort = "name"; }
      return next;
    });
  const params = useDebounced(useMemo(() => toParams(f), [f]), 300);
  const meta = useAsync((s) => api.meta(s), []);
  const res = useAsync((s) => api.products(params, s), [JSON.stringify(params)]);
  const n = activeCount(f);
  const ignored = NUMERIC_FIELDS.filter(([k]) => f[k].trim() !== "" && num(f[k]) === undefined).map(([, label]) => label);
  const isUnverified = (id: string) => (res.data?.criteria[id] ?? []).some((c) => c.status === "UNVERIFIED");
  const unverifiedShown = res.data ? res.data.items.filter((p) => isUnverified(p.product_id)).length : 0;
  const toggleCat = (c: Category) => set("categories", f.categories.includes(c) ? f.categories.filter((x) => x !== c) : [...f.categories, c]);

  const filters = (
    <div className="space-y-5">
      <fieldset>
        <legend className="label">Category</legend>
        <div className="flex flex-wrap gap-1.5">{CATEGORIES.map((c) => <CheckPill key={c} checked={f.categories.includes(c)} onChange={() => toggleCat(c)}>{CATEGORY_LABEL[c]}</CheckPill>)}</div>
      </fieldset>
      <Field label="Platform">
        <select className="input" value={f.platform} onChange={(e) => set("platform", e.target.value)}>
          <option value="">Any platform</option>
          {meta.data?.platforms.map((p) => <option key={p}>{p}</option>)}
        </select>
      </Field>
      <fieldset className="space-y-2">
        <legend className="label">AI performance</legend>
        <select aria-label="AI metric" className="input" value={f.aiMetric} onChange={(e) => set("aiMetric", e.target.value as Filters["aiMetric"])}>
          <option value="">Metric…</option>
          {Object.entries(METRIC_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <input aria-label="Minimum AI performance" className="input num" inputMode="decimal" placeholder="Minimum value" value={f.minAi} onChange={(e) => set("minAi", e.target.value)} />
        <p className="text-2xs leading-snug text-subtle">Metrics are never converted: TOPS, FP4 TFLOPS and FP32 TFLOPS are separate.</p>
      </fieldset>
      {(f.minAi && !f.aiMetric) && <p role="note" className="-mt-2 text-2xs text-warn">Choose a metric above - the minimum is ignored without one.</p>}
      {(f.aiMetric && !f.minAi) && <p role="note" className="-mt-2 text-2xs text-warn">Enter a minimum value to apply this metric.</p>}
      <Field label="Mode">
        <select className="input" value={f.mode} onChange={(e) => set("mode", e.target.value as Filters["mode"])}>
          <option value="any">Base or Super mode</option><option value="base">Base (not labelled Super)</option><option value="super">Super mode only</option>
        </select>
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Min. memory (GB)"><input className="input num" inputMode="decimal" placeholder="16" value={f.minRam} onChange={(e) => set("minRam", e.target.value)} /></Field>
        <Field label="Max. power (W)"><input className="input num" inputMode="decimal" placeholder="30" value={f.maxPower} onChange={(e) => set("maxPower", e.target.value)} /></Field>
      </div>
      <Field label="Operates down to (°C)"><input className="input num" inputMode="decimal" placeholder="-20" value={f.tempDown} onChange={(e) => set("tempDown", e.target.value)} /></Field>
      {ignored.length > 0 && <p role="note" className="text-2xs text-warn">Not applied - enter a number only (no units): {ignored.join(", ")}.</p>}
      <Field label="Lifecycle">
        <select className="input" value={f.lifecycle} onChange={(e) => set("lifecycle", e.target.value)}>
          <option value="">Any</option>{meta.data?.lifecycles.map((p) => <option key={p}>{p}</option>)}
        </select>
      </Field>
      <label className="flex cursor-pointer items-start gap-2.5 rounded-xl bg-sunken p-3 text-sm"><input type="checkbox" className="mt-0.5 h-4 w-4 accent-[rgb(118,185,0)]" checked={f.includeUnverified} onChange={(e) => set("includeUnverified", e.target.checked)} />
        <span>Include products the catalog cannot verify <span className="mt-0.5 block text-xs text-subtle">Shown separately otherwise; never counted as matches.</span></span></label>
      {n > 0 && <Button variant="ghost" size="sm" onClick={() => setF({ ...EMPTY_FILTERS, sort: f.sort, order: f.order })}><X className="h-3.5 w-3.5" />Clear {n} filter{n > 1 ? "s" : ""}</Button>}
    </div>
  );

  return (
    <>
      <PageHeader eyebrow="Catalog" title="Product catalog" subtitle="Jetson and IGX modules, developer kits and partner systems. Every value links to its datasheet page." />
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-[17.5rem_minmax(0,1fr)]">
        <aside>
          <Button className="mb-3 w-full lg:hidden" onClick={() => setOpen((o) => !o)} aria-expanded={open}><Filter className="h-4 w-4" />Filters{n ? ` (${n})` : ""}</Button>
          <div className={`surface p-5 ${open ? "block animate-scale-in" : "hidden"} lg:sticky lg:top-24 lg:block`}>{filters}</div>
        </aside>
        <section aria-live="polite" className="min-w-0">
          <div className="mb-5 flex flex-wrap items-center gap-3">
            <div className="relative min-w-[14rem] flex-1">
              <Search className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-subtle" />
              <input aria-label="Search products" className="input pl-10" placeholder="Search name, manufacturer, platform or any specification…" value={f.q} onChange={(e) => set("q", e.target.value)} />
            </div>
            <select aria-label="Sort by" className="input w-auto" value={f.sort} onChange={(e) => set("sort", e.target.value as Filters["sort"])}>
              <option value="name">Name</option><option value="relevance">Relevance (search)</option><option value="ai_tops">AI performance (TOPS)</option><option value="fp4_tflops">FP4 AI (TFLOPS)</option>
              <option value="fp32_tflops">FP32 (TFLOPS)</option><option value="ram_gb">Memory</option><option value="power_w">Power</option>
            </select>
            <select aria-label="Sort order" className="input w-auto" value={f.order} onChange={(e) => set("order", e.target.value as "asc" | "desc")}>
              <option value="asc">Ascending</option><option value="desc">Descending</option>
            </select>
          </div>

          {res.error && <ErrorBanner error={res.error} onRetry={res.reload} title={res.error.code === "INVALID_REQUEST" ? "These filters can't be combined" : undefined} />}
          {res.loading && !res.data && (
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3" aria-busy="true" aria-label="Loading products">
              {Array.from({ length: 6 }, (_, i) => <div key={i} className="surface space-y-3 p-5"><Skeleton className="h-5 w-2/3" /><Skeleton className="h-4 w-1/2" /><Skeleton className="h-10 w-1/3" /><Skeleton className="h-14" /><Skeleton className="h-9" /></div>)}
            </div>
          )}
          {res.data && (
            <>
              <p className="mb-4 text-sm text-muted">
                <span className="num font-semibold text-fg">{res.data.total - unverifiedShown}</span> product{res.data.total - unverifiedShown === 1 ? "" : "s"}{n ? " confirmed" : ""}
                {unverifiedShown > 0 && <span className="text-warn"> · {unverifiedShown} unverified (not confirmed matches)</span>}
                {res.loading && <span className="ml-2 text-xs text-subtle">updating…</span>}
              </p>
              {res.data.items.length === 0 ? (
                <EmptyState icon={<SearchX className="h-6 w-6" />} title="No products confirmed"
                  action={n ? <Button onClick={() => setF({ ...EMPTY_FILTERS })}>Clear filters</Button> : undefined}>
                  {res.data.unverified.length ? "No product is confirmed by the catalog for these filters, but some could not be checked (see below)." : "Nothing in the catalog matches these filters."}
                </EmptyState>
              ) : (
                <div className="stagger grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3">
                  {res.data.items.map((p) => <ProductCard key={p.product_id} p={p} criteria={res.data!.criteria[p.product_id]} />)}
                </div>
              )}
              {res.data.unverified.length > 0 && (
                <details className="mt-6 rounded-2xl border border-warn-line bg-warn-soft p-5" open={res.data.items.length === 0}>
                  <summary className="cursor-pointer text-sm font-semibold text-warn">{res.data.unverified.length} product{res.data.unverified.length > 1 ? "s" : ""} could not be verified — not confirmed matches</summary>
                  <p className="mt-2 text-sm text-fg/80">The catalog has no value to confirm or rule these out. Absence of data is not treated as “No”.</p>
                  <ul className="mt-3 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
                    {res.data.unverified.map((u) => <li key={u.product_id}><Link className="font-medium hover:underline" to={`/catalog/${u.product_id}`}>{u.name}</Link> <Badge tone="amber">{u.requirements.join("; ")}</Badge></li>)}
                  </ul>
                </details>
              )}
            </>
          )}
        </section>
      </div>
    </>
  );
}
