import { FileText, Info } from "lucide-react";
import { Link } from "react-router-dom";
import { Badge } from "@/components/ui";
import { CATEGORY_HINT, CATEGORY_LABEL, basisChips, pageLabel } from "@/lib/format";
import { api } from "@/services/api";
import type { FigureOut, FlagOut, ProductSummary, SourceRef } from "@/types/api";

export function CategoryBadge({ p }: { p: Pick<ProductSummary, "category" | "category_basis"> }) {
  const tone = p.category === "system" ? "blue" : p.category === "module" ? "green" : "neutral";
  return <Badge tone={tone} title={`${CATEGORY_HINT[p.category] ?? ""}\nBasis: ${p.category_basis}`}>{CATEGORY_LABEL[p.category] ?? p.category}</Badge>;
}

/** Link to the exact datasheet page that backs a value. */
export function SourceChip({ productId, source, compact }: { productId: string; source: Pick<SourceRef, "datasheet" | "page">; compact?: boolean }) {
  return (
    <a
      href={api.datasheetUrl(productId, source.page)}
      target="_blank"
      rel="noreferrer"
      title={`${source.datasheet}, page ${source.page}`}
      className="inline-flex items-center gap-1 rounded-md bg-ink-100 px-1.5 py-0.5 text-[11px] font-medium text-ink-600 hover:bg-nv-light hover:text-nv-dark"
    >
      <FileText className="h-3 w-3" />
      {compact ? `p.${source.page}` : pageLabel(source.datasheet, source.page)}
    </a>
  );
}

export function FigureChips({ f }: { f: FigureOut }) {
  return (
    <span className="inline-flex flex-wrap gap-1">
      {basisChips(f).map((c) => <Badge key={c.text} tone={c.warn ? "amber" : "neutral"}>{c.text}</Badge>)}
    </span>
  );
}

export function FlagList({ flags, compact }: { flags: FlagOut[]; compact?: boolean }) {
  if (!flags.length) return null;
  const tone = (s: string) => (s === "CONFLICT" ? "red" : s === "AMBIGUOUS" ? "amber" : "blue");
  return (
    <ul className={compact ? "space-y-1.5" : "space-y-2"}>
      {flags.map((f) => (
        <li key={f.flag_id} className="flex gap-2 text-sm">
          <Badge tone={tone(f.severity)} className="mt-0.5 h-fit">{f.severity.toLowerCase()}</Badge>
          <span className="text-ink-700">{f.message} <span className="text-xs text-ink-400">({f.flag_id}{f.attribute ? ` · ${f.attribute}` : ""}, p.{f.page})</span></span>
        </li>
      ))}
    </ul>
  );
}

export function FlagMark({ ids, flags }: { ids: string[]; flags: FlagOut[] }) {
  const hit = flags.filter((f) => ids.includes(f.flag_id));
  if (!hit.length) return null;
  const worst = hit.some((f) => f.severity === "CONFLICT") ? "text-red-600" : hit.some((f) => f.severity === "AMBIGUOUS") ? "text-amber-600" : "text-sky-600";
  return <span title={hit.map((f) => `${f.severity}: ${f.message}`).join("\n")} className={worst}><Info className="inline h-3.5 w-3.5" aria-label="Datasheet note" /></span>;
}

export function ProductLink({ p }: { p: Pick<ProductSummary, "product_id" | "name"> }) {
  return <Link to={`/catalog/${p.product_id}`} className="font-medium text-ink-900 underline-offset-2 hover:text-nv-dark hover:underline">{p.name}</Link>;
}

export function KeyFigures({ p, max = 4 }: { p: ProductSummary; max?: number }) {
  const figs = p.figures.filter((f) => f.metric !== "FP32_TFLOPS").slice(0, max);
  if (!figs.length) return <p className="text-xs text-ink-400">No AI performance figure in the catalog.</p>;
  return (
    <ul className="space-y-1.5">
      {figs.map((f) => (
        <li key={f.spec.spec_id} className="text-sm">
          <span className="text-ink-500">{f.attribute}</span>{" "}
          <span className="font-semibold text-ink-900">{f.value}</span>{" "}
          <FigureChips f={f} />
        </li>
      ))}
    </ul>
  );
}
