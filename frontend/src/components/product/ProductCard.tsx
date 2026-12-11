import clsx from "clsx";
import { ArrowUpRight, Check, CircleHelp, GitCompareArrows, Plus } from "lucide-react";
import { Link } from "react-router-dom";
import { Badge, Button } from "@/components/ui";
import { CategoryBadge, KeyFigures, SourceChip } from "@/components/product/parts";
import { useCompareSelection } from "@/hooks/useCompareSelection";
import type { CriterionOut, ProductSummary } from "@/types/api";

export function ProductCard({ p, criteria }: { p: ProductSummary; criteria?: CriterionOut[] }) {
  const cmp = useCompareSelection();
  const picked = cmp.has(p.product_id);
  const unverified = !!criteria?.some((c) => c.status === "UNVERIFIED");
  const spec = (a: string) => p.key_specs.find((s) => s.attribute === a);
  const mem = spec("Memory");
  const power = p.key_specs.filter((s) => /^(Power Envelope|Max Power Consumption)/.test(s.attribute));
  return (
    <article className={clsx("surface-interactive group relative flex min-w-0 flex-col overflow-hidden p-5", picked && "border-accent/60 shadow-glow")} data-testid="product-card">
      <span aria-hidden className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-accent to-transparent opacity-0 transition group-hover:opacity-100" />
      <div className="mb-4 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="truncate text-base font-semibold"><Link to={`/catalog/${p.product_id}`} data-cursor="card" className="after:absolute after:inset-0 hover:text-accent-strong">{p.name}</Link></h3>
          <p className="mt-0.5 truncate text-xs text-subtle">{[p.manufacturer, p.platform, p.module_family].filter(Boolean).join(" · ") || "—"}</p>
        </div>
        <CategoryBadge p={p} />
      </div>
      <KeyFigures p={p} hero />
      <dl className="mt-4 grid grid-cols-2 gap-x-3 gap-y-1 rounded-xl bg-sunken px-3 py-2.5 text-xs">
        <div><dt className="text-subtle">Memory</dt><dd className="num mt-0.5 font-medium">{mem?.value ?? <span className="font-sans text-subtle">Not in catalog</span>}</dd></div>
        <div>
          <dt className="text-subtle">Power</dt>
          <dd className="num mt-0.5 font-medium">
            {power.length === 0 ? <span className="font-sans text-subtle">Not in catalog</span> : power.map((s) => (
              <span key={s.spec_id} className="block">{s.value}{s.attribute !== "Power Envelope" && <span className="font-sans font-normal text-subtle"> {s.attribute.replace("Power Envelope, ", "").replace("Max Power Consumption", "max")}</span>}</span>
            ))}
          </dd>
        </div>
      </dl>
      {criteria && criteria.length > 0 && (
        <ul className={clsx("mt-3 space-y-1.5 rounded-xl border px-3 py-2.5 text-xs text-fg/90", unverified ? "border-warn-line bg-warn-soft" : "border-accent/25 bg-accent-soft")} aria-label={unverified ? "Why this is not confirmed" : "Why this matched"}>
          {criteria.map((c) => (
            <li key={c.requirement} className="flex gap-1.5">
              {c.status === "UNVERIFIED" ? <CircleHelp className="mt-0.5 h-3 w-3 shrink-0 text-warn" /> : <Check className="mt-0.5 h-3 w-3 shrink-0 text-accent-strong" />}
              <span>{c.status === "UNVERIFIED" ? <strong className="font-semibold">Could not be verified - not a confirmed match. </strong> : null}{c.detail}{c.caveats.map((v) => <em key={v} className="block not-italic text-warn">{v}</em>)}</span>
            </li>
          ))}
        </ul>
      )}
      <div className="relative z-10 mt-4 flex flex-wrap items-center gap-1.5">
        <SourceChip productId={p.product_id} source={{ datasheet: p.datasheet, page: 1 }} />
        {p.lifecycle && <Badge tone={p.lifecycle === "EOL" ? "red" : "green"}>{p.lifecycle}</Badge>}
        {unverified && <Badge tone="amber" title="The catalog has no value to confirm a requirement for this product">Unverified</Badge>}
        {p.flag_count > 0 && <Badge tone="amber" title="Datasheet conflicts/ambiguities are listed on the detail page">{p.flag_count} note{p.flag_count > 1 ? "s" : ""}</Badge>}
      </div>
      <div className="relative z-10 mt-5 flex items-center justify-between gap-2">
        <Button size="sm" variant={picked ? "primary" : "secondary"} onClick={() => cmp.toggle(p.product_id)} disabled={!picked && cmp.full}
          aria-pressed={picked} title={!picked && cmp.full ? "You can compare up to 6 products" : undefined}>
          {picked ? <GitCompareArrows className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}{picked ? "In comparison" : "Compare"}
        </Button>
        <Link to={`/catalog/${p.product_id}`} className="inline-flex items-center gap-1 text-sm font-medium text-muted transition group-hover:text-accent-strong">Details <ArrowUpRight className="h-3.5 w-3.5" /></Link>
      </div>
    </article>
  );
}
