import { ArrowRight, Check, GitCompareArrows, Plus } from "lucide-react";
import { Link } from "react-router-dom";
import { Badge, Button } from "@/components/ui";
import { KeyFigures, CategoryBadge, SourceChip } from "@/components/product/parts";
import { useCompareSelection } from "@/hooks/useCompareSelection";
import type { CriterionOut, ProductSummary } from "@/types/api";

export function ProductCard({ p, criteria }: { p: ProductSummary; criteria?: CriterionOut[] }) {
  const cmp = useCompareSelection();
  const picked = cmp.has(p.product_id);
  const spec = (a: string) => p.key_specs.find((s) => s.attribute === a);
  const mem = spec("Memory");
  const power = p.key_specs.filter((s) => /^(Power Envelope|Max Power Consumption)/.test(s.attribute));
  return (
    <article className="card flex min-w-0 flex-col p-4 transition hover:border-ink-300 hover:shadow-pop" data-testid="product-card">
      <div className="mb-3 flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="truncate text-base font-semibold"><Link to={`/catalog/${p.product_id}`} className="hover:text-nv-dark">{p.name}</Link></h3>
          <p className="truncate text-xs text-ink-500">{[p.manufacturer, p.platform, p.module_family].filter(Boolean).join(" · ") || "—"}</p>
        </div>
        <CategoryBadge p={p} />
      </div>
      <KeyFigures p={p} />
      <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1 border-t border-ink-100 pt-3 text-xs">
        <div><dt className="text-ink-400">Memory</dt><dd className="font-medium text-ink-800">{mem?.value ?? "Not in catalog"}</dd></div>
        <div>
          <dt className="text-ink-400">Power</dt>
          <dd className="font-medium text-ink-800">
            {power.length === 0 ? "Not in catalog" : power.map((s) => (
              <span key={s.spec_id} className="block">{s.value}{s.attribute !== "Power Envelope" && <span className="font-normal text-ink-400"> {s.attribute.replace("Power Envelope, ", "").replace("Max Power Consumption", "max")}</span>}</span>
            ))}
          </dd>
        </div>
      </dl>
      {criteria && criteria.length > 0 && (
        <ul className="mt-3 space-y-1 rounded-lg bg-nv-tint p-2.5 text-xs text-ink-700" aria-label="Why this matched">
          {criteria.map((c) => (
            <li key={c.requirement} className="flex gap-1.5"><Check className="mt-0.5 h-3 w-3 shrink-0 text-nv-dark" /><span>{c.detail}{c.caveats.map((v) => <em key={v} className="block text-amber-700">{v}</em>)}</span></li>
          ))}
        </ul>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-1.5">
        <SourceChip productId={p.product_id} source={{ datasheet: p.datasheet, page: 1 }} />
        {p.lifecycle && <Badge tone={p.lifecycle === "EOL" ? "red" : "green"}>{p.lifecycle}</Badge>}
        {p.flag_count > 0 && <Badge tone="amber" title="Datasheet conflicts/ambiguities are listed on the detail page">{p.flag_count} note{p.flag_count > 1 ? "s" : ""}</Badge>}
      </div>
      <div className="mt-4 flex items-center justify-between gap-2">
        <Button size="sm" variant={picked ? "primary" : "secondary"} onClick={() => cmp.toggle(p.product_id)} disabled={!picked && cmp.full}
          aria-pressed={picked} title={!picked && cmp.full ? "You can compare up to 6 products" : undefined}>
          {picked ? <GitCompareArrows className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}{picked ? "In comparison" : "Compare"}
        </Button>
        <Link to={`/catalog/${p.product_id}`} className="inline-flex items-center gap-1 text-sm font-medium text-ink-700 hover:text-nv-dark">Details <ArrowRight className="h-3.5 w-3.5" /></Link>
      </div>
    </article>
  );
}
