import { Check, CircleHelp, X } from "lucide-react";
import { Link } from "react-router-dom";
import { CategoryBadge, KeyFigures, SourceChip } from "@/components/product/parts";
import { Badge } from "@/components/ui";
import { FIT_LABEL } from "@/lib/format";
import type { CriterionOut, Recommendation } from "@/types/api";

function Criteria({ items, kind, productId }: { items: CriterionOut[]; kind: "MET" | "UNVERIFIED" | "NOT_MET"; productId: string }) {
  if (!items.length) return null;
  const meta = {
    MET: { title: "Confirmed by the catalog", Icon: Check, cls: "text-nv-dark", box: "bg-nv-tint border-nv/30" },
    UNVERIFIED: { title: "Could not be verified — not a confirmed match", Icon: CircleHelp, cls: "text-amber-600", box: "bg-amber-50 border-amber-200" },
    NOT_MET: { title: "Not met", Icon: X, cls: "text-red-600", box: "bg-red-50 border-red-200" },
  }[kind];
  return (
    <div className={`rounded-lg border p-3 ${meta.box}`} data-testid={`criteria-${kind}`}>
      <h4 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-ink-600">{meta.title}</h4>
      <ul className="space-y-2">
        {items.map((c) => (
          <li key={c.requirement} className="flex gap-2 text-sm">
            <meta.Icon className={`mt-0.5 h-4 w-4 shrink-0 ${meta.cls}`} aria-hidden />
            <div className="min-w-0">
              <p className="font-medium text-ink-900">{c.label}</p>
              <p className="text-ink-600">{c.detail}</p>
              {c.caveats.map((v) => <p key={v} className="text-xs text-amber-700">{v}</p>)}
              {c.evidence.length > 0 && <div className="mt-1 flex flex-wrap gap-1">{c.evidence.map((e) => <SourceChip key={e.spec_id} productId={productId} source={e.source} compact />)}</div>}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function RecommendationCard({ rec }: { rec: Recommendation }) {
  const p = rec.product;
  const tone = rec.fit === "FULL_MATCH" ? "green" : rec.fit === "MATCH_PENDING_VERIFICATION" ? "amber" : "red";
  const total = rec.met.length + rec.not_met.length + rec.unverified.length;
  return (
    <article className="card p-5" data-testid="recommendation" data-fit={rec.fit}>
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-ink-900 text-sm font-bold text-nv">{rec.rank}</span>
          <div>
            <h3 className="text-lg font-semibold"><Link to={`/catalog/${p.product_id}`} className="hover:text-nv-dark">{p.name}</Link></h3>
            <p className="text-xs text-ink-500">{[p.manufacturer, p.platform].filter(Boolean).join(" · ")}</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2"><CategoryBadge p={p} /><Badge tone={tone}>{FIT_LABEL[rec.fit]}</Badge><Badge>{rec.met.length}/{total} confirmed</Badge></div>
      </header>
      <div className="mt-4 grid gap-4 lg:grid-cols-[1fr_16rem]">
        <div className="space-y-3">
          <Criteria items={rec.met} kind="MET" productId={p.product_id} />
          <Criteria items={rec.unverified} kind="UNVERIFIED" productId={p.product_id} />
          <Criteria items={rec.not_met} kind="NOT_MET" productId={p.product_id} />
        </div>
        <div className="rounded-lg bg-ink-50 p-3"><p className="label">Key performance</p><KeyFigures p={p} /></div>
      </div>
      {rec.caveats.length > 0 && <ul className="mt-3 list-disc space-y-0.5 pl-5 text-xs text-amber-800">{rec.caveats.map((c) => <li key={c}>{c}</li>)}</ul>}
      <details className="mt-3 text-sm"><summary className="cursor-pointer text-xs font-medium text-ink-500">Why this ranking (full explanation)</summary><p className="mt-2 text-ink-600">{rec.explanation}</p></details>
    </article>
  );
}
