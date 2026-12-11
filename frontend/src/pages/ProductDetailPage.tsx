import { ArrowLeft, ExternalLink, GitCompareArrows, Plus } from "lucide-react";
import { Link, useParams } from "react-router-dom";
import { CategoryBadge, FigureChips, FlagList, FlagMark, SourceChip } from "@/components/product/parts";
import { Badge, Button, EmptyState, ErrorBanner, Skeleton } from "@/components/ui";
import { useAsync } from "@/hooks/useAsync";
import { useCompareSelection } from "@/hooks/useCompareSelection";
import { groupBy } from "@/lib/format";
import { api } from "@/services/api";

export default function ProductDetailPage() {
  const { id = "" } = useParams();
  const { data: p, error, loading, reload } = useAsync((s) => api.product(id, s), [id]);
  const cmp = useCompareSelection();

  if (error?.code === "PRODUCT_NOT_FOUND")
    return <EmptyState title="Product not found" action={<Link to="/catalog"><Button>Back to catalog</Button></Link>}>No product with id “{id}” exists in the catalog.</EmptyState>;
  if (error) return <ErrorBanner error={error} onRetry={reload} />;
  if (loading || !p)
    return <div className="space-y-4" aria-busy="true" aria-label="Loading product"><Skeleton className="h-8 w-1/3" /><Skeleton className="h-24" /><Skeleton className="h-64" /></div>;

  const picked = cmp.has(p.product_id);
  const groups = groupBy(p.specs, (s) => s.spec_type);
  return (
    <div className="space-y-6">
      <Link to="/catalog" className="inline-flex items-center gap-1 text-sm text-ink-500 hover:text-nv-dark"><ArrowLeft className="h-4 w-4" />Catalog</Link>
      <header className="card flex flex-wrap items-start justify-between gap-4 p-5">
        <div>
          <div className="mb-2 flex flex-wrap items-center gap-2"><CategoryBadge p={p} />{p.lifecycle && <Badge tone={p.lifecycle === "EOL" ? "red" : "green"}>{p.lifecycle}</Badge>}</div>
          <h1 className="text-2xl font-semibold sm:text-3xl">{p.name}</h1>
          <p className="mt-1 text-sm text-ink-500">{[p.manufacturer, p.product_line, p.platform, p.module_family].filter(Boolean).join(" · ") || "Manufacturer not stated in datasheet"}</p>
          <p className="mt-1 text-xs text-ink-400">Category basis: {p.category_basis}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant={picked ? "primary" : "secondary"} onClick={() => cmp.toggle(p.product_id)} disabled={!picked && cmp.full} aria-pressed={picked}>
            {picked ? <GitCompareArrows className="h-4 w-4" /> : <Plus className="h-4 w-4" />}{picked ? "In comparison" : "Add to comparison"}
          </Button>
          <a href={api.datasheetUrl(p.product_id, 1)} target="_blank" rel="noreferrer"><Button variant="dark"><ExternalLink className="h-4 w-4" />Open datasheet</Button></a>
        </div>
      </header>

      {p.summary && (
        <section className="card p-5">
          <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-ink-500">Datasheet summary</h2>
          <p className="text-sm text-ink-700">{p.summary.value}</p>
          <div className="mt-3"><SourceChip productId={p.product_id} source={p.summary.source} /></div>
        </section>
      )}

      {p.figures.length > 0 && (
        <section className="card p-5">
          <h2 className="mb-1 text-sm font-semibold uppercase tracking-wide text-ink-500">Performance figures</h2>
          <p className="mb-3 text-xs text-ink-400">Precision, sparsity and mode are shown exactly as the datasheet states them. TOPS, FP4 TFLOPS and FP32 TFLOPS are different measures and are not converted.</p>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[34rem] text-left text-sm">
              <thead className="text-xs text-ink-400"><tr><th className="py-1.5 pr-3 font-medium">Attribute</th><th className="py-1.5 pr-3 font-medium">Value</th><th className="py-1.5 pr-3 font-medium">Stated basis</th><th className="py-1.5 font-medium">Source</th></tr></thead>
              <tbody className="divide-y divide-ink-100">
                {p.figures.map((f) => (
                  <tr key={f.spec.spec_id}>
                    <td className="py-2 pr-3 text-ink-600">{f.attribute}</td>
                    <td className="py-2 pr-3 font-semibold text-ink-900">{f.value} <FlagMark ids={f.spec.flag_ids} flags={p.flags} /></td>
                    <td className="py-2 pr-3"><FigureChips f={f} />{f.basis.text && <span className="ml-1 text-xs text-ink-400">{f.basis.text}</span>}</td>
                    <td className="py-2"><SourceChip productId={p.product_id} source={f.spec.source} compact /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {p.flags.length > 0 && (
        <section className="card border-amber-200 bg-amber-50/50 p-5" aria-label="Conflicts and ambiguities">
          <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-amber-900">Conflicts &amp; ambiguities ({p.flags.length})</h2>
          <FlagList flags={p.flags} />
        </section>
      )}

      <section className="card overflow-hidden">
        <h2 className="border-b border-ink-100 p-5 text-sm font-semibold uppercase tracking-wide text-ink-500">All specifications ({p.specs.length})</h2>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[32rem] text-left text-sm">
            <tbody>
              {groups.map(([type, rows]) => (
                <GroupRows key={type} type={type} rows={rows} p={p} />
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

function GroupRows({ type, rows, p }: { type: string; rows: import("@/types/api").SpecOut[]; p: import("@/types/api").ProductDetail }) {
  return (
    <>
      <tr className="bg-ink-50"><th colSpan={3} className="px-5 py-2 text-xs font-semibold uppercase tracking-wide text-ink-500">{type}</th></tr>
      {rows.map((s) => (
        <tr key={s.spec_id} className="border-t border-ink-100">
          <td className="w-1/3 px-5 py-2 text-ink-600">{s.attribute}</td>
          <td className="px-3 py-2 font-medium text-ink-900">{s.value ?? <span className="text-ink-400">Not in catalog</span>} <FlagMark ids={s.flag_ids} flags={p.flags} /></td>
          <td className="whitespace-nowrap px-5 py-2 text-right"><SourceChip productId={p.product_id} source={s.source} compact /></td>
        </tr>
      ))}
    </>
  );
}
