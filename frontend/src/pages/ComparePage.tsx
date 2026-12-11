import clsx from "clsx";
import { AlertTriangle, GitCompareArrows, Info, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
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
    <div className="card mb-6 p-4">
      <div className="mb-3 flex flex-wrap items-center gap-2" aria-label="Selected products">
        {cmp.ids.length === 0 && <p className="text-sm text-ink-500">Select 2–{MAX_COMPARE} products to compare.</p>}
        {cmp.ids.map((id) => (
          <span key={id} className="inline-flex items-center gap-1 rounded-lg bg-ink-900 py-1 pl-2.5 pr-1 text-sm text-white">
            {byId.get(id)?.name ?? id}
            <button aria-label={`Remove ${byId.get(id)?.name ?? id}`} onClick={() => cmp.remove(id)} className="rounded p-0.5 hover:bg-ink-700"><X className="h-3.5 w-3.5" /></button>
          </span>
        ))}
        {cmp.ids.length > 0 && <Button size="sm" variant="ghost" onClick={cmp.clear}>Clear all</Button>}
      </div>
      <input className="input" aria-label="Find a product to add" placeholder={cmp.full ? `Maximum of ${MAX_COMPARE} products reached` : "Search products to add…"} value={q} disabled={cmp.full} onChange={(e) => setQ(e.target.value)} />
      {all.error && <div className="mt-3"><ErrorBanner error={all.error} onRetry={all.reload} /></div>}
      {q && !cmp.full && (
        <ul className="mt-2 max-h-56 divide-y divide-ink-100 overflow-auto rounded-lg border border-ink-200" role="listbox" aria-label="Matching products">
          {options.length === 0 && <li className="p-3 text-sm text-ink-500">No matching product.</li>}
          {options.slice(0, 20).map((p) => (
            <li key={p.product_id}><button className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm hover:bg-nv-tint" onClick={() => { cmp.add(p.product_id); setQ(""); }}>
              <span className="font-medium">{p.name}</span><CategoryBadge p={p} /></button></li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Cell({ row, i, data }: { row: CompareRow; i: number; data: CompareResponse }) {
  const c = row.cells[i];
  const top = row.higher_is_better && row.highest_product_ids.includes(c.product_id);
  if (!c.present) return <td className="px-4 py-2.5 text-xs italic text-ink-400">Not in catalog</td>;
  return (
    <td className="px-4 py-2.5 align-top">
      <span className={clsx("text-ink-900", top ? "font-bold" : "font-medium")}>{c.value}</span>
      {top && <span className="ml-1 text-[11px] font-semibold text-ink-500" title="Highest value for this capability attribute among the compared products (a larger value is shown only where larger means more capability)">▲ highest</span>}{" "}
      <FlagMark ids={c.flag_ids} flags={data.flags} />
      {c.source && <span className="ml-1"><SourceChip productId={c.product_id} source={c.source} compact /></span>}
    </td>
  );
}

export default function ComparePage() {
  const cmp = useCompareSelection();
  const [sp, setSp] = useSearchParams();
  const [diffOnly, setDiffOnly] = useState(false);
  // URL <-> selection: a shared link (?ids=a,b) seeds the selection once.
  useEffect(() => {
    const ids = (sp.get("ids") ?? "").split(",").filter(Boolean);
    if (ids.length && ids.join() !== cmp.ids.join()) cmp.set(ids);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => { setSp(cmp.ids.length ? { ids: cmp.ids.join(",") } : {}, { replace: true }); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [cmp.ids.join()]);

  const ready = cmp.ids.length >= 2;
  const res = useAsync((s) => api.compare(cmp.ids, s), [cmp.ids.join()], ready);
  const data = res.data;
  const rows = data ? (diffOnly ? data.rows.filter((r) => r.differs) : data.rows) : [];
  const grouped = groupBy(rows, (r) => r.spec_type);
  const notComparable = data?.rows.filter((r) => !r.directly_comparable) ?? [];

  return (
    <>
      <PageHeader title="Compare products" subtitle="Side-by-side catalog values with original units and terminology. Differences are highlighted neutrally (a difference is not a verdict); non-comparable figures are flagged, never converted." />
      <Picker />
      {!ready && <EmptyState icon={<GitCompareArrows className="h-8 w-8" />} title="Pick at least two products" action={<Link to="/catalog"><Button variant="primary">Browse catalog</Button></Link>}>Add products above, or use “Compare” on any catalog card.</EmptyState>}
      {ready && res.error && <ErrorBanner error={res.error} onRetry={res.reload} />}
      {ready && res.loading && !data && <div aria-busy="true" aria-label="Loading comparison" className="space-y-2"><Skeleton className="h-12" />{Array.from({ length: 8 }, (_, i) => <Skeleton key={i} className="h-8" />)}</div>}
      {ready && data && (
        <div className="space-y-4">
          {data.warnings.length > 0 && (
            <div role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
              <p className="mb-1.5 flex items-center gap-2 font-semibold"><AlertTriangle className="h-4 w-4" />Read before comparing</p>
              <ul className="list-disc space-y-1 pl-5">{data.warnings.map((w) => <li key={w}>{w}</li>)}</ul>
            </div>
          )}
          {data.flags.length > 0 && (
            <details className="card p-4"><summary className="cursor-pointer text-sm font-semibold">{data.flags.length} datasheet conflict/ambiguity note{data.flags.length > 1 ? "s" : ""} for these products</summary><div className="mt-3"><FlagList flags={data.flags} compact /></div></details>
          )}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-ink-500"><span className="font-semibold text-ink-900">{rows.length}</span> attributes shown · <span className="font-medium text-sky-700">{data.rows.filter((r) => r.differs).length} differ</span>{notComparable.length > 0 && <> · <span className="text-amber-700">{notComparable.length} not directly comparable</span></>}</p>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="accent-[#76B900]" checked={diffOnly} onChange={(e) => setDiffOnly(e.target.checked)} />Differences only</label>
          </div>
          <div className="card overflow-x-auto">
            <table className="w-full min-w-[40rem] border-collapse text-left text-sm" aria-label="Product comparison">
              <thead>
                <tr className="border-b border-ink-200 bg-ink-50 align-top">
                  <th className="sticky left-0 z-10 min-w-[11rem] bg-ink-50 px-4 py-3 text-xs font-medium uppercase tracking-wide text-ink-500">Attribute</th>
                  {data.products.map((p) => (
                    <th key={p.product_id} className="min-w-[11rem] px-4 py-3 font-normal">
                      <Link to={`/catalog/${p.product_id}`} className="block font-semibold text-ink-900 hover:text-nv-dark">{p.name}</Link>
                      <span className="mt-1 inline-block"><CategoryBadge p={p} /></span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 && <tr><td colSpan={data.products.length + 1} className="p-8 text-center text-ink-500">These products have no differing attributes.</td></tr>}
                {grouped.map(([type, rs]) => (
                  <GroupBlock key={type} type={type} rows={rs} data={data} />
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </>
  );
}

function GroupBlock({ type, rows, data }: { type: string; rows: CompareRow[]; data: CompareResponse }) {
  return (
    <>
      <tr className="bg-ink-50"><th colSpan={data.products.length + 1} className="px-4 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-ink-500">{type}</th></tr>
      {rows.map((r) => (
        <tr key={r.attribute} data-differs={r.differs} className={clsx("border-t border-ink-100", r.differs && "bg-sky-50/70")}>
          <th scope="row" className={clsx("sticky left-0 z-10 px-4 py-2.5 align-top text-sm font-normal text-ink-700", r.differs ? "border-l-2 border-sky-400 bg-sky-50" : "bg-white")}>
            {r.attribute}
            {!r.directly_comparable && (
              <span className="mt-1 flex items-start gap-1 text-[11px] font-normal text-amber-700" title={r.comparability_note ?? undefined}>
                <Info className="mt-0.5 h-3 w-3 shrink-0" /><Badge tone="amber">not directly comparable</Badge>
              </span>
            )}
            {r.comparability_note && <span className="mt-1 block text-[11px] font-normal text-amber-700">{r.comparability_note}</span>}
          </th>
          {r.cells.map((_, i) => <Cell key={i} row={r} i={i} data={data} />)}
        </tr>
      ))}
    </>
  );
}
