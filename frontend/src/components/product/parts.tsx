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
      className="inline-flex items-center gap-1 rounded-md border border-line bg-sunken px-1.5 py-0.5 text-2xs font-medium text-muted transition hover:border-accent/50 hover:bg-accent-soft hover:text-accent-strong"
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
    <ul className={compact ? "space-y-1.5" : "space-y-2.5"}>
      {flags.map((f) => (
        <li key={f.flag_id} className="flex gap-2.5 text-sm">
          <Badge tone={tone(f.severity)} className="mt-0.5 h-fit">{f.severity.toLowerCase()}</Badge>
          <span className="text-fg/90">{f.message} <span className="text-xs text-subtle">({f.flag_id}{f.attribute ? ` · ${f.attribute}` : ""}, p.{f.page})</span></span>
        </li>
      ))}
    </ul>
  );
}

export function FlagMark({ ids, flags }: { ids: string[]; flags: FlagOut[] }) {
  const hit = flags.filter((f) => ids.includes(f.flag_id));
  if (!hit.length) return null;
  const worst = hit.some((f) => f.severity === "CONFLICT") ? "text-danger" : hit.some((f) => f.severity === "AMBIGUOUS") ? "text-warn" : "text-info";
  return <span title={hit.map((f) => `${f.severity}: ${f.message}`).join("\n")} className={worst}><Info className="inline h-3.5 w-3.5" aria-label="Datasheet note" /></span>;
}

export function ProductLink({ p }: { p: Pick<ProductSummary, "product_id" | "name"> }) {
  return <Link to={`/catalog/${p.product_id}`} className="font-medium text-fg underline-offset-2 hover:text-accent-strong hover:underline">{p.name}</Link>;
}

/** Split "1,035 TOPS" into the number and its unit so the number can be set large in mono type. */
export function splitValue(v: string | null): { num: string; unit: string } {
  const m = (v ?? "").match(/^(-?[\d.,]+)\s*(.*)$/);
  return m ? { num: m[1], unit: m[2] } : { num: v ?? "—", unit: "" };
}

export function KeyFigures({ p, max = 3, hero = false }: { p: ProductSummary; max?: number; hero?: boolean }) {
  const figs = p.figures.filter((f) => f.metric !== "FP32_TFLOPS").slice(0, max);
  if (!figs.length) return <p className="text-xs text-subtle">No AI performance figure in the catalog.</p>;
  return (
    <ul className="space-y-2.5">
      {figs.map((f, i) => {
        const { num, unit } = splitValue(f.value);
        const big = hero && i === 0;
        return (
          <li key={f.spec.spec_id}>
            <p className="text-2xs text-subtle">{f.attribute}</p>
            <p className="flex flex-wrap items-baseline gap-x-1.5 gap-y-1">
              <span className={`num font-semibold text-fg ${big ? "text-3xl" : "text-lg"}`}>{num}</span>
              <span className="text-xs font-medium text-muted">{unit}</span>
              <FigureChips f={f} />
            </p>
          </li>
        );
      })}
    </ul>
  );
}
