import clsx from "clsx";
import { AlertTriangle, GitCompareArrows, Info, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { CategoryBadge, FlagList, FlagMark, SourceChip } from "@/components/product/parts";
import { Badge, Button, EmptyState, ErrorBanner, PageHeader, Skeleton } from "@/components/ui";
import { MAX_COMPARE, useCompareSelection } from "@/hooks/useCompareSelection";
import { useAsync } from "@/hooks/useAsync";
import { groupBy } from "@/lib/format";
import { api } from "@/services/api";
import type { CompareResponse, CompareRow } from "@/types/api";

function Picker() {
  const cmp = useCompareSelection();
  const [q, setQ] = useState("");
  const all = useAsync((s) => api.products({ sort: "name" }, s), []);
  const options = useMemo(() => (all.data?.items ?? []).filter((p) => !cmp.has(p.product_id) && p.name.toLowerCase().includes(q.toLowerCase())), [all.data, cmp, q]);
  const byId = new Map((all.data?.items ?? []).map((p) => [p.product_id, p]));
  return (
    <div className="surface relative z-20 mb-6 p-5">
      <div className="mb-3 flex flex-wrap items-center gap-2" aria-label="Selected products">
        {cmp.ids.length === 0 && <p className="text-sm text-muted">Select 2–{MAX_COMPARE} products to compare.</p>}
        {cmp.ids.map((id) => (
          <span key={id} className="animate-scale-in inline-flex items-center gap-1.5 rounded-xl bg-inverse py-1.5 pl-3 pr-1.5 text-sm font-medium text-on-inverse dark:bg-raised dark:text-fg dark:ring-1 dark:ring-line-strong">
            {byId.get(id)?.name ?? id}
            <button aria-label={`Remove ${byId.get(id)?.name ?? id}`} onClick={() => cmp.remove(id)} className="grid h-5 w-5 place-items-center rounded-md opacity-70 transition hover:bg-on-inverse/20 dark:hover:bg-line hover:opacity-100"><X className="h-3.5 w-3.5" /></button>
          </span>
        ))}
        {cmp.ids.length > 0 && <Button size="sm" variant="ghost" onClick={cmp.clear}>Clear all</Button>}
      </div>
      <input className="input" aria-label="Find a product to add" onKeyDown={(e) => { if (e.key === "Escape") setQ(""); }} placeholder={cmp.full ? `Maximum of ${MAX_COMPARE} products reached` : "Search products to add…"} value={q} disabled={cmp.full} onChange={(e) => setQ(e.target.value)} />
      {all.error && <div className="mt-3"><ErrorBanner error={all.error} onRetry={all.reload} /></div>}
      {q && !cmp.full && (
        <ul className="animate-scale-in absolute inset-x-5 top-full z-30 mt-1 max-h-64 divide-y divide-line overflow-auto rounded-xl border border-line bg-raised shadow-pop" aria-label="Matching products">
          {options.length === 0 && <li className="p-3 text-sm text-muted">No matching product.</li>}
          {options.slice(0, 20).map((p) => (
            <li key={p.product_id}><button className="flex w-full items-center justify-between gap-2 px-4 py-2.5 text-left text-sm transition hover:bg-accent-soft" onClick={() => { cmp.add(p.product_id); setQ(""); }}>
              <span className="font-medium">{p.name}</span><CategoryBadge p={p} /></button></li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Cell({ row, i, data, hot, onHover }: { row: CompareRow; i: number; data: CompareResponse; hot: boolean; onHover: () => void }) {
  const c = row.cells[i];
  const top = row.higher_is_better && row.highest_product_ids.includes(c.product_id);
  if (!c.present) return <td onMouseEnter={onHover} className={clsx("px-4 py-3 text-xs italic text-subtle transition-colors", hot && "bg-sunken/70")}>Not in catalog</td>;
  return (
    <td onMouseEnter={onHover} className={clsx("px-4 py-3 align-top transition-colors", hot && "bg-sunken/70")}>
      <span className={clsx("num text-fg", top ? "font-bold" : "font-medium")}>{c.value}</span>
      {top && <span className="ml-1.5 text-2xs font-semibold text-muted" title="Highest value for this capability attribute among the compared products (a larger value is shown only where larger means more capability)">▲ highest</span>}{" "}
      <FlagMark ids={c.flag_ids} flags={data.flags} />
      {c.source && <span className="ml-1 inline-block"><SourceChip productId={c.product_id} source={c.source} compact /></span>}
    </td>
  );
}

export default function ComparePage() {
  const cmp = useCompareSelection();
  const [sp, setSp] = useSearchParams();
  const [diffOnly, setDiffOnly] = useState(false);
  const [hotCol, setHotCol] = useState<number | null>(null);
  // URL <-> selection: a shared link (?ids=a,b) seeds the selection once.
  useEffect(() => {
    const ids = (sp.get("ids") ?? "").split(",").filter(Boolean);
    if (ids.length && ids.join() !== cmp.ids.join()) cmp.set(ids);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const firstSync = useRef(true);   // the first run would overwrite a shared ?ids= link with the not-yet-seeded (empty) selection
  useEffect(() => {
    if (firstSync.current) { firstSync.current = false; return; }
    setSp(cmp.ids.length ? { ids: cmp.ids.join(",") } : {}, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cmp.ids.join()]);

  const ready = cmp.ids.length >= 2;
  const res = useAsync((s) => api.compare(cmp.ids, s), [cmp.ids.join()], ready);
  const data = res.data;
  const rows = data ? (diffOnly ? data.rows.filter((r) => r.differs) : data.rows) : [];
  const grouped = groupBy(rows, (r) => r.spec_type);
  const notComparable = data?.rows.filter((r) => !r.directly_comparable) ?? [];

  return (
    <>
      <PageHeader eyebrow="Compare" title="Compare products" subtitle="Side-by-side catalog values with original units and terminology. Differences are highlighted neutrally (a difference is not a verdict); non-comparable figures are flagged, never converted." />
      <Picker />
      {!ready && <EmptyState icon={<GitCompareArrows className="h-6 w-6" />} title="Pick at least two products" action={<Link to="/catalog"><Button variant="primary">Browse catalog</Button></Link>}>Add products above, or use “Compare” on any catalog card.</EmptyState>}
      {ready && res.error && <ErrorBanner error={res.error} onRetry={res.reload} />}
      {ready && res.loading && !data && <div aria-busy="true" aria-label="Loading comparison" className="space-y-2"><Skeleton className="h-16" />{Array.from({ length: 8 }, (_, i) => <Skeleton key={i} className="h-9" />)}</div>}
      {ready && data && (
        <div className="space-y-5 animate-fade-in">
          {data.warnings.length > 0 && (
            <div role="alert" className="rounded-2xl border border-warn-line bg-warn-soft p-5 text-sm">
              <p className="mb-2 flex items-center gap-2 font-semibold text-warn"><AlertTriangle className="h-4 w-4" />Read before comparing</p>
              <ul className="list-disc space-y-1.5 pl-5 text-fg/90">{data.warnings.map((w) => <li key={w}>{w}</li>)}</ul>
            </div>
          )}
          {data.flags.length > 0 && (
            <details className="surface p-5"><summary className="cursor-pointer text-sm font-semibold">{data.flags.length} datasheet conflict/ambiguity note{data.flags.length > 1 ? "s" : ""} for these products</summary><div className="mt-4"><FlagList flags={data.flags} compact /></div></details>
          )}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-muted"><span className="num font-semibold text-fg">{rows.length}</span> attributes shown · <span className="font-medium text-info">{data.rows.filter((r) => r.differs).length} differ</span>{notComparable.length > 0 && <> · <span className="text-warn">{notComparable.length} not directly comparable</span></>}</p>
            <label className="flex cursor-pointer items-center gap-2.5 text-sm"><input type="checkbox" className="peer sr-only" checked={diffOnly} onChange={(e) => setDiffOnly(e.target.checked)} />
              <span aria-hidden className="relative h-5 w-9 rounded-full bg-line-strong transition peer-checked:bg-accent peer-focus-visible:ring-2 peer-focus-visible:ring-accent after:absolute after:left-0.5 after:top-0.5 after:h-4 after:w-4 after:rounded-full after:bg-white after:shadow after:transition peer-checked:after:translate-x-4" />
              Differences only</label>
          </div>
          <div className={clsx("surface overflow-x-auto transition-opacity", res.loading && "pointer-events-none opacity-50")} aria-busy={res.loading}>
            <table className="w-full min-w-[40rem] border-collapse text-left text-sm" aria-label="Product comparison">
              <thead>
                <tr className="border-b border-line bg-sunken/60 align-top">
                  <th className="sticky left-0 z-10 w-[15rem] min-w-[11rem] bg-sunken px-4 py-4 text-2xs font-semibold uppercase tracking-[0.1em] text-subtle">Attribute</th>
                  {data.products.map((p, i) => (
                    <th key={p.product_id} onMouseEnter={() => setHotCol(i)} onMouseLeave={() => setHotCol(null)} className="min-w-[12rem] px-4 py-4 font-normal">
                      <Link to={`/catalog/${p.product_id}`} className="block text-base font-semibold text-fg hover:text-accent-strong">{p.name}</Link>
                      <span className="mt-1.5 inline-block"><CategoryBadge p={p} /></span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody onMouseLeave={() => setHotCol(null)}>
                {rows.length === 0 && <tr><td colSpan={data.products.length + 1} className="p-10 text-center text-muted">These products have no differing attributes.</td></tr>}
                {grouped.map(([type, rs]) => <GroupBlock key={type} type={type} rows={rs} data={data} hotCol={hotCol} setHotCol={setHotCol} />)}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </>
  );
}

function GroupBlock({ type, rows, data, hotCol, setHotCol }: { type: string; rows: CompareRow[]; data: CompareResponse; hotCol: number | null; setHotCol: (i: number | null) => void }) {
  return (
    <>
      <tr className="bg-sunken/60"><th colSpan={data.products.length + 1} className="px-4 py-2 text-2xs font-semibold uppercase tracking-[0.1em] text-subtle">{type}</th></tr>
      {rows.map((r) => (
        <tr key={r.attribute} data-differs={r.differs} className={clsx("group border-t border-line transition-colors hover:bg-sunken/50", r.differs && "bg-info-soft/60")}>
          <th scope="row" className={clsx("sticky left-0 z-10 px-4 py-3 align-top text-sm font-normal text-fg/90 transition-colors group-hover:bg-sunken", r.differs ? "border-l-2 border-info bg-info-soft" : "bg-surface")}>
            {r.attribute}
            {!r.directly_comparable && (
              <span className="mt-1 flex items-start gap-1 text-2xs font-normal text-warn" title={r.comparability_note ?? undefined}>
                <Info className="mt-0.5 h-3 w-3 shrink-0" /><Badge tone="amber">not directly comparable</Badge>
              </span>
            )}
            {r.comparability_note && <span className="mt-1 block text-2xs font-normal leading-snug text-warn">{r.comparability_note}</span>}
          </th>
          {r.cells.map((_, i) => <Cell key={i} row={r} i={i} data={data} hot={hotCol === i} onHover={() => setHotCol(i)} />)}
        </tr>
      ))}
    </>
  );
}
