import clsx from "clsx";
import { AlertTriangle, BadgeCheck, ChevronDown, Database, FileText, GitCompareArrows } from "lucide-react";
import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { CategoryBadge, SourceChip } from "@/components/product/parts";
import { Badge, Button } from "@/components/ui";
import { useCompareSelection } from "@/hooks/useCompareSelection";
import { answerBody, Markdownish } from "@/lib/markdown";
import type { ChatResponse } from "@/types/api";

const GROUNDING: Record<ChatResponse["grounding"]["status"], { label: string; tone: "green" | "amber" | "neutral"; hint: string }> = {
  verified: { label: "Verified against catalog", tone: "green", hint: "Every citation resolves, every number appears in the catalog evidence, and unverified products are not presented as matches." },
  template_fallback: { label: "Built directly from catalog values", tone: "amber", hint: "The AI wording failed verification, so this answer lists catalog values only." },
  deterministic: { label: "Catalog lookup", tone: "neutral", hint: "No AI wording was needed for this reply." },
};

export function AssistantMessage({ id, r, onSend }: { id: string; r: ChatResponse; onSend: (t: string) => void }) {
  const [trace, setTrace] = useState(false);
  const nav = useNavigate();
  const cmp = useCompareSelection();
  const g = GROUNDING[r.grounding.status];
  const cite = (n: number) => {
    const el = document.getElementById(`src-${id}-${n}`);
    el?.scrollIntoView({ behavior: "smooth", block: "center" });
    el?.classList.remove("flash"); void el?.offsetWidth; el?.classList.add("flash");
  };
  const comparable = r.products.length >= 2 && ["compare", "rank", "filter", "recommend"].includes(r.intent);
  return (
    <div className="space-y-3" data-testid="assistant-message">
      <Markdownish text={answerBody(r.answer)} onCite={cite} />

      {r.clarification && (
        <div className="rounded-lg border border-ink-200 bg-ink-50 p-3">
          <p className="mb-2 text-sm font-medium">{r.clarification.question}</p>
          <div className="flex flex-wrap gap-2">
            {r.clarification.options.map((o) => <Button key={o.product_id} size="sm" onClick={() => onSend(o.name)}>{o.name}</Button>)}
          </div>
        </div>
      )}

      {r.products.length > 0 && (
        <div>
          <p className="label">Products referenced</p>
          <ul className="grid gap-2 sm:grid-cols-2">
            {r.products.slice(0, 6).map((p) => (
              <li key={p.product_id}>
                <Link to={`/catalog/${p.product_id}`} className="flex items-center justify-between gap-2 rounded-lg border border-ink-200 bg-white px-3 py-2 transition hover:border-nv">
                  <span className="min-w-0"><span className="block truncate text-sm font-semibold text-ink-900">{p.name}</span><span className="block truncate text-xs text-ink-500">{p.manufacturer ?? p.platform ?? ""}</span></span>
                  <CategoryBadge p={p} />
                </Link>
              </li>
            ))}
          </ul>
          {comparable && (
            <Button size="sm" className="mt-2" onClick={() => { cmp.set(r.products.slice(0, 6).map((p) => p.product_id)); nav("/compare"); }}>
              <GitCompareArrows className="h-3.5 w-3.5" />Compare these {Math.min(r.products.length, 6)}
            </Button>
          )}
        </div>
      )}

      {r.limitations.length > 0 && (
        <section aria-label="Limitations" className="rounded-lg border border-amber-200 bg-amber-50 p-3">
          <h4 className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-amber-900"><AlertTriangle className="h-3.5 w-3.5" />Limitations &amp; missing information</h4>
          <ul className="list-disc space-y-1 pl-5 text-sm text-amber-950/90 marker:text-amber-500">{r.limitations.map((l, i) => <li key={i}>{l}</li>)}</ul>
        </section>
      )}

      {r.sources.length > 0 && (
        <section aria-label="Sources">
          <h4 className="label flex items-center gap-1.5"><FileText className="h-3.5 w-3.5" />Datasheet sources</h4>
          <ol className="space-y-1">
            {r.sources.map((c) => (
              <li key={c.n} id={`src-${id}-${c.n}`} className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 rounded px-1 py-0.5 text-xs text-ink-600">
                <span className="inline-flex h-4 min-w-4 items-center justify-center rounded bg-nv-light px-1 text-[10px] font-bold text-nv-dark">{c.n}</span>
                <span className="font-medium text-ink-800">{c.product_name}</span>
                <span>{c.source.attribute}: <span className="font-medium text-ink-800">{c.source.value}</span></span>
                <SourceChip productId={c.product_id} source={c.source} />
              </li>
            ))}
          </ol>
        </section>
      )}

      <div className="flex flex-wrap items-center gap-2 border-t border-ink-100 pt-2">
        <Badge tone={g.tone} title={g.hint}>{g.tone === "green" && <BadgeCheck className="h-3 w-3" />}{g.label}</Badge>
        {r.model && r.grounding.status !== "deterministic" && <Badge title="Model used for understanding and wording">{r.model}</Badge>}
        <button className="ml-auto inline-flex items-center gap-1 text-[11px] font-medium text-ink-400 hover:text-ink-700" aria-expanded={trace} onClick={() => setTrace((t) => !t)}>
          <Database className="h-3 w-3" />How this was answered<ChevronDown className={clsx("h-3 w-3 transition", trace && "rotate-180")} />
        </button>
      </div>
      {trace && (
        <ol className="space-y-0.5 rounded-lg bg-ink-50 p-3 font-mono text-[11px] text-ink-600">
          {r.trace.map((t, i) => <li key={i}>{i + 1}. {t}</li>)}
          {r.grounding.checks.length > 0 && <li className="text-ink-500">checks: {r.grounding.checks.join("; ")}</li>}
        </ol>
      )}
    </div>
  );
}
