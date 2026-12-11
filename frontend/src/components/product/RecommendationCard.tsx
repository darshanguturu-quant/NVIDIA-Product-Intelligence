import { Check, CircleHelp, X } from "lucide-react";
import { Link } from "react-router-dom";
import { CategoryBadge, KeyFigures, SourceChip } from "@/components/product/parts";
import { Badge, Ring } from "@/components/ui";
import { FIT_LABEL } from "@/lib/format";
import type { CriterionOut, Recommendation } from "@/types/api";

const LANES = {
  MET: { title: "Confirmed by the catalog", Icon: Check, icon: "text-accent-strong", box: "border-accent/30 bg-accent-soft" },
  UNVERIFIED: { title: "Could not be verified — not a confirmed match", Icon: CircleHelp, icon: "text-warn", box: "border-warn-line bg-warn-soft" },
  NOT_MET: { title: "Not met", Icon: X, icon: "text-danger", box: "border-danger-line bg-danger-soft" },
} as const;

function Criteria({ items, kind, productId }: { items: CriterionOut[]; kind: keyof typeof LANES; productId: string }) {
  if (!items.length) return null;
  const meta = LANES[kind];
  return (
    <div className={`rounded-xl border p-3.5 ${meta.box}`} data-testid={`criteria-${kind}`}>
      <h4 className="mb-2 text-2xs font-semibold uppercase tracking-[0.1em] text-muted">{meta.title}</h4>
      <ul className="space-y-2.5">
        {items.map((c) => (
          <li key={c.requirement} className="flex gap-2.5 text-sm">
            <span className={`mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-surface ${meta.icon}`}><meta.Icon className="h-3 w-3" aria-hidden strokeWidth={3} /></span>
            <div className="min-w-0">
              <p className="font-medium text-fg">{c.label}</p>
              <p className="text-muted">{c.detail}</p>
              {c.caveats.map((v) => <p key={v} className="mt-0.5 text-xs text-warn">{v}</p>)}
              {c.evidence.length > 0 && <div className="mt-1.5 flex flex-wrap gap-1">{c.evidence.map((e) => <SourceChip key={e.spec_id} productId={productId} source={e.source} compact />)}</div>}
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
    <article className={`surface relative overflow-hidden p-5 sm:p-6 ${rec.fit === "FULL_MATCH" ? "border-accent/50" : ""}`} data-testid="recommendation" data-fit={rec.fit}>
      {rec.fit === "FULL_MATCH" && <div aria-hidden className="aurora pointer-events-none absolute inset-x-0 top-0 h-28" />}
      <header className="relative flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-center gap-4">
          <Ring value={rec.met.length} total={total} size={60} />
          <div>
            <p className="eyebrow mb-1">Rank {rec.rank}</p>
            <h3 className="text-xl font-semibold"><Link to={`/catalog/${p.product_id}`} className="hover:text-accent-strong">{p.name}</Link></h3>
            <p className="mt-0.5 text-xs text-subtle">{[p.manufacturer, p.platform].filter(Boolean).join(" · ")}</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2"><CategoryBadge p={p} /><Badge tone={tone}>{FIT_LABEL[rec.fit]}</Badge><Badge>{rec.met.length}/{total} confirmed</Badge></div>
      </header>
      <div className="relative mt-5 grid gap-4 lg:grid-cols-[1fr_17rem]">
        <div className="space-y-3">
          <Criteria items={rec.met} kind="MET" productId={p.product_id} />
          <Criteria items={rec.unverified} kind="UNVERIFIED" productId={p.product_id} />
          <Criteria items={rec.not_met} kind="NOT_MET" productId={p.product_id} />
        </div>
        <div className="rounded-xl bg-sunken p-4"><p className="label">Key performance</p><KeyFigures p={p} /></div>
      </div>
      {rec.caveats.length > 0 && <ul className="relative mt-4 list-disc space-y-0.5 pl-5 text-xs text-warn">{rec.caveats.map((c) => <li key={c}>{c}</li>)}</ul>}
      <details className="relative mt-4 text-sm"><summary className="cursor-pointer text-xs font-medium text-subtle transition hover:text-fg">Why this ranking (full explanation)</summary><p className="mt-2 leading-relaxed text-muted">{rec.explanation}</p></details>
    </article>
  );
}
