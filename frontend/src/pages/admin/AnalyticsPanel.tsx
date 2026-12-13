import { useState } from "react";
import { Button, ErrorBanner, Skeleton } from "@/components/ui";
import { useAsync } from "@/hooks/useAsync";
import { api } from "@/services/api";

const pct = (v: number | null) => (v === null ? "—" : `${Math.round(v * 100)}%`);
const ms = (v: number | null) => (v === null ? "—" : v >= 1000 ? `${(v / 1000).toFixed(1)} s` : `${Math.round(v)} ms`);

export function Tile({ label, value, hint }: { label: string; value: string | number; hint?: string }) {
  return <div className="surface p-4" title={hint}><p className="label">{label}</p><p className="num text-2xl font-semibold">{value}</p></div>;
}

/** Single-series magnitude bars: one hue, value printed beside each bar so colour carries no information alone. */
export function BarList({ title, rows, empty, max }: { title: string; rows: { label: string; value: number }[]; empty: string; max?: number }) {
  const top = max ?? Math.max(1, ...rows.map((r) => r.value));
  return (
    <section className="surface p-5" aria-label={title}>
      <h3 className="mb-3 text-sm">{title}</h3>
      {rows.length === 0 ? <p className="text-sm text-subtle">{empty}</p> : (
        <table className="w-full text-sm">
          <tbody>{rows.map((r) => (
            <tr key={r.label} title={`${r.label}: ${r.value}`} className="hover:bg-sunken">
              <th scope="row" className="w-2/5 py-1 pr-3 text-left font-normal text-fg/90"><span className="line-clamp-1">{r.label}</span></th>
              <td className="py-1"><div className="h-2 rounded-r bg-accent" style={{ width: `${(r.value / top) * 100}%`, minWidth: r.value ? 4 : 0 }} /></td>
              <td className="num w-12 py-1 pl-2 text-right text-muted">{r.value}</td>
            </tr>))}
          </tbody>
        </table>
      )}
    </section>
  );
}

export default function AnalyticsPanel() {
  const [days, setDays] = useState(30);
  const res = useAsync((s) => api.admin.analytics(days, s), [days]);
  if (res.error) return <ErrorBanner error={res.error} onRetry={res.reload} />;
  const d = res.data;
  if (!d) return <Skeleton className="h-64" />;
  const tokens = (m: (typeof d.models)[number]) => (m.prompt_tokens === null ? "not reported" : `${m.prompt_tokens} in / ${m.completion_tokens ?? 0} out`);
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        {[7, 30, 90].map((n) => <Button key={n} size="sm" variant={days === n ? "dark" : "secondary"} aria-pressed={days === n} onClick={() => setDays(n)}>Last {n} days</Button>)}
        <Button size="sm" variant="ghost" onClick={res.reload}>Refresh</Button>
        <span className="text-xs text-subtle">Recorded activity only{d.questions_stored ? "" : " · question text is not stored"}.</span>
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Tile label="Products" value={d.catalog.products} /><Tile label="Datasheets" value={d.catalog.datasheets} />
        <Tile label="Catalog completeness" value={pct(d.catalog.completeness)} hint={d.catalog.completeness_note} /><Tile label="Questions asked" value={d.activity.chat} />
        <Tile label="Comparisons" value={d.activity.compare} /><Tile label="Recommendations" value={d.activity.recommend} />
        <Tile label="Median answer time" value={ms(d.latency_ms.p50)} hint={`95th percentile ${ms(d.latency_ms.p95)} over ${d.latency_ms.count} answers`} /><Tile label="Blocked requests" value={d.blocked} />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <BarList title="Most referenced products" empty="No product activity yet." rows={d.top_products.map((p) => ({ label: p.name, value: p.count }))} />
        <BarList title="Common customer questions" empty={d.questions_stored ? "No questions yet." : "Question text is not stored."} rows={d.common_questions.map((q) => ({ label: q.question, value: q.count }))} />
        <BarList title="Events per day" empty="No activity in this period." rows={d.daily.map((x) => ({ label: x.date, value: x.events }))} />
        <BarList title={`Catalog fields filled (of ${d.catalog.products} products)`} empty="No products." max={Math.max(1, d.catalog.products)} rows={d.catalog.products ? d.catalog.completeness_fields.map((f) => ({ label: f.field, value: f.products })) : []} />
      </div>
      <section className="surface p-5" aria-label="Unanswered questions">
        <h3 className="mb-3 text-sm">Unanswered questions</h3>
        {d.unanswered.length === 0 ? <p className="text-sm text-subtle">None recorded.</p> : <ul className="divide-y divide-line text-sm">{d.unanswered.map((u, i) => <li key={i} className="flex justify-between gap-3 py-1.5"><span>{u.question ?? "(text not stored)"}</span><span className="num shrink-0 text-xs text-subtle">{u.ts.slice(0, 16).replace("T", " ")}</span></li>)}</ul>}
      </section>
      <section className="surface overflow-x-auto p-5" aria-label="Model usage">
        <h3 className="mb-3 text-sm">Model usage and errors</h3>
        {d.models.length === 0 ? <p className="text-sm text-subtle">No model calls recorded.</p> : (
          <table className="w-full text-left text-sm"><thead className="text-2xs uppercase text-subtle"><tr><th className="py-1">Model</th><th>Requests</th><th>Calls</th><th>Errors</th><th>Tokens</th></tr></thead>
            <tbody>{d.models.map((m) => <tr key={m.model} className="border-t border-line"><td className="py-1.5">{m.model}</td><td className="num">{m.requests}</td><td className="num">{m.calls}</td><td className="num">{m.errors}</td><td className="num">{tokens(m)}</td></tr>)}</tbody></table>
        )}
        {Object.keys(d.errors).length > 0 && <p className="mt-3 text-sm text-danger">Failed requests: {Object.entries(d.errors).map(([k, v]) => `${k} × ${v}`).join(", ")}</p>}
      </section>
    </div>
  );
}
