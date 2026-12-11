import { ArrowLeft, ExternalLink, GitCompareArrows, Plus } from "lucide-react";
import { Link, useParams } from "react-router-dom";
import { CategoryBadge, FigureChips, FlagList, FlagMark, SourceChip, splitValue } from "@/components/product/parts";
import { Badge, Button, EmptyState, ErrorBanner, Skeleton } from "@/components/ui";
import { useAsync } from "@/hooks/useAsync";
import { useCompareSelection } from "@/hooks/useCompareSelection";
import { groupBy } from "@/lib/format";
import { api } from "@/services/api";
import type { ProductDetail, SpecOut } from "@/types/api";

export default function ProductDetailPage() {
  const { id = "" } = useParams();
  const { data: p, error, loading, reload } = useAsync((s) => api.product(id, s), [id]);
  const cmp = useCompareSelection();

  if (error?.code === "PRODUCT_NOT_FOUND")
    return <EmptyState title="Product not found" action={<Link to="/catalog"><Button>Back to catalog</Button></Link>}>No product with id “{id}” exists in the catalog.</EmptyState>;
  if (error) return <ErrorBanner error={error} onRetry={reload} />;
  if (loading || !p)
    return <div className="space-y-4" aria-busy="true" aria-label="Loading product"><Skeleton className="h-10 w-1/3" /><Skeleton className="h-32" /><Skeleton className="h-72" /></div>;

  const picked = cmp.has(p.product_id);
  const groups = groupBy(p.specs, (s) => s.spec_type);
  return (
    <div className="space-y-8">
      <Link to="/catalog" className="inline-flex items-center gap-1.5 text-sm text-muted transition hover:text-accent-strong"><ArrowLeft className="h-4 w-4" />Catalog</Link>
      <header className="surface relative overflow-hidden p-6 sm:p-8">
        <div aria-hidden className="aurora pointer-events-none absolute inset-x-0 top-0 h-40" />
        <div className="relative flex flex-wrap items-start justify-between gap-5">
          <div>
            <div className="mb-3 flex flex-wrap items-center gap-2"><CategoryBadge p={p} />{p.lifecycle && <Badge tone={p.lifecycle === "EOL" ? "red" : "green"}>{p.lifecycle}</Badge>}</div>
            <h1 className="text-3xl font-semibold sm:text-4xl">{p.name}</h1>
            <p className="mt-2 text-sm text-muted">{[p.manufacturer, p.product_line, p.platform, p.module_family].filter(Boolean).join(" · ") || "Manufacturer not stated in datasheet"}</p>
            <p className="mt-1 text-xs text-subtle">Category basis: {p.category_basis}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant={picked ? "primary" : "secondary"} onClick={() => cmp.toggle(p.product_id)} disabled={!picked && cmp.full} aria-pressed={picked}>
              {picked ? <GitCompareArrows className="h-4 w-4" /> : <Plus className="h-4 w-4" />}{picked ? "In comparison" : "Add to comparison"}
            </Button>
            <a href={api.datasheetUrl(p.product_id, 1)} target="_blank" rel="noreferrer"><Button variant="dark"><ExternalLink className="h-4 w-4" />Open datasheet</Button></a>
          </div>
        </div>
      </header>

      {p.summary && (
        <section className="surface p-6">
          <h2 className="label">Datasheet summary</h2>
          <p className="max-w-3xl text-[15px] leading-7 text-fg/90">{p.summary.value}</p>
          <div className="mt-3"><SourceChip productId={p.product_id} source={p.summary.source} /></div>
        </section>
      )}

      {p.figures.length > 0 && (
        <section>
          <h2 className="mb-1 text-lg font-semibold">Performance figures</h2>
          <p className="mb-4 max-w-3xl text-sm text-muted">Precision, sparsity and mode are shown exactly as the datasheet states them. TOPS, FP4 TFLOPS and FP32 TFLOPS are different measures and are not converted.</p>
          <div className="stagger grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {p.figures.map((f) => { const { num, unit } = splitValue(f.value); return (
              <div key={f.spec.spec_id} className="surface p-5">
                <p className="text-xs text-subtle">{f.attribute}</p>
                <p className="mt-2 flex items-baseline gap-2"><span className="num text-4xl font-semibold">{num}</span><span className="text-sm font-medium text-muted">{unit}</span><FlagMark ids={f.spec.flag_ids} flags={p.flags} /></p>
                <div className="mt-3 flex flex-wrap items-center gap-1.5"><FigureChips f={f} />{f.basis.text && <span className="text-2xs text-subtle">{f.basis.text}</span>}</div>
                <div className="mt-3"><SourceChip productId={p.product_id} source={f.spec.source} compact /></div>
              </div>
            ); })}
          </div>
        </section>
      )}

      {p.flags.length > 0 && (
        <section className="rounded-2xl border border-warn-line bg-warn-soft p-6" aria-label="Conflicts and ambiguities">
          <h2 className="mb-4 text-2xs font-semibold uppercase tracking-[0.1em] text-warn">Conflicts &amp; ambiguities ({p.flags.length})</h2>
          <FlagList flags={p.flags} />
        </section>
      )}

      <section className="surface overflow-hidden">
        <h2 className="border-b border-line px-6 py-4 text-lg font-semibold">All specifications <span className="num text-sm font-normal text-subtle">({p.specs.length})</span></h2>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[32rem] text-left text-sm">
            <tbody>{groups.map(([type, rows]) => <GroupRows key={type} type={type} rows={rows} p={p} />)}</tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

function GroupRows({ type, rows, p }: { type: string; rows: SpecOut[]; p: ProductDetail }) {
  return (
    <>
      <tr className="bg-sunken"><th colSpan={3} className="px-6 py-2 text-2xs font-semibold uppercase tracking-[0.1em] text-subtle">{type}</th></tr>
      {rows.map((s) => (
        <tr key={s.spec_id} className="border-t border-line transition hover:bg-sunken/60">
          <td className="w-1/3 px-6 py-2.5 text-muted">{s.attribute}</td>
          <td className="num px-3 py-2.5 font-medium">{s.value ?? <span className="font-sans text-subtle">Not in catalog</span>} <FlagMark ids={s.flag_ids} flags={p.flags} /></td>
          <td className="whitespace-nowrap px-6 py-2.5 text-right"><SourceChip productId={p.product_id} source={s.source} compact /></td>
        </tr>
      ))}
    </>
  );
}
