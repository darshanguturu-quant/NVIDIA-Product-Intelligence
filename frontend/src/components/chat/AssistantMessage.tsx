import clsx from "clsx";
import { AlertTriangle, BadgeCheck, Check, ChevronDown, Copy, Database, FileText, GitCompareArrows } from "lucide-react";
import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { CategoryBadge, SourceChip } from "@/components/product/parts";
import { Badge, Button } from "@/components/ui";
import { useCompareSelection } from "@/hooks/useCompareSelection";
import { useReveal } from "@/hooks/useReveal";
import { answerBody, Markdownish } from "@/lib/markdown";
import type { ChatResponse } from "@/types/api";

const GROUNDING: Record<ChatResponse["grounding"]["status"], { label: string; tone: "green" | "amber" | "neutral"; hint: string }> = {
  verified: { label: "Verified against catalog", tone: "green", hint: "Every citation resolves, every number is supported by the fact cited beside it, and unverified products are not presented as matches." },
  template_fallback: { label: "Built directly from catalog values", tone: "amber", hint: "The AI wording failed verification, so this answer lists catalog values only." },
  deterministic: { label: "Catalog lookup", tone: "neutral", hint: "No AI wording was needed for this reply." },
};

export function AssistantMessage({ id, r, onSend, animate = false }: { id: string; r: ChatResponse; onSend: (t: string) => void; animate?: boolean }) {
  const [trace, setTrace] = useState(false);
  const [copied, setCopied] = useState(false);
  const nav = useNavigate();
  const cmp = useCompareSelection();
  const g = GROUNDING[r.grounding.status];
  const body = answerBody(r.answer);
  const { shown, done } = useReveal(body, animate);
  const cite = (n: number) => {
    const el = document.getElementById(`src-${id}-${n}`);
    el?.scrollIntoView({ behavior: "smooth", block: "center" });
    el?.classList.remove("flash"); void el?.offsetWidth; el?.classList.add("flash");
  };
  const status = (id: string) => r.product_statuses?.[id];                       // CONFIRMED | UNVERIFIED | NOT_MET (filter / recommend answers only)
  const confirmed = r.products.filter((p) => !status(p.product_id) || status(p.product_id) === "CONFIRMED");
  const comparable = confirmed.length >= 2 && ["compare", "rank", "filter", "recommend"].includes(r.intent);
  const copy = async () => {
    try { await navigator.clipboard.writeText(r.answer); setCopied(true); setTimeout(() => setCopied(false), 1600); } catch { /* clipboard blocked */ }
  };
  return (
    <div className="space-y-4" data-testid="assistant-message">
      <div className="relative">
        <Markdownish text={shown} onCite={cite} valid={new Set(r.sources.map((c) => c.n))} />
        {!done && <span aria-hidden className="ml-0.5 inline-block h-4 w-0.5 translate-y-0.5 animate-caret bg-accent" />}
      </div>

      <div className={clsx("space-y-4 transition-all duration-500", done ? "translate-y-0 opacity-100" : "pointer-events-none translate-y-2 opacity-0")}>
        {r.clarification && (
          <div className="rounded-xl border border-line bg-sunken p-4">
            <p className="mb-2.5 text-sm font-medium">{r.clarification.question}</p>
            <div className="flex flex-wrap gap-2">
              {r.clarification.options.map((o) => <Button key={o.product_id} size="sm" onClick={() => onSend(o.name)}>{o.name}</Button>)}
            </div>
          </div>
        )}

        {r.products.length > 0 && (
          <div>
            <p className="label">{r.product_statuses && Object.keys(r.product_statuses).length ? "Candidates (status shown; only confirmed products are matches)" : "Products referenced"}</p>
            <ul className="stagger grid gap-2 sm:grid-cols-2">
              {r.products.slice(0, 6).map((p) => (
                <li key={p.product_id}>
                  <Link to={`/catalog/${p.product_id}`} data-cursor="card" className="surface-interactive flex items-center justify-between gap-2 px-3.5 py-2.5">
                    <span className="min-w-0"><span className="block truncate text-sm font-semibold">{p.name}</span><span className="block truncate text-xs text-subtle">{p.manufacturer ?? p.platform ?? ""}</span></span>
                    <span className="flex shrink-0 flex-col items-end gap-1">
                      {status(p.product_id) === "UNVERIFIED" && <Badge tone="amber" title="The catalog cannot confirm this requirement for this product">Unverified</Badge>}
                      {status(p.product_id) === "NOT_MET" && <Badge tone="red">Not met</Badge>}
                      <CategoryBadge p={p} />
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
            {comparable && (
              <Button size="sm" className="mt-2.5" onClick={() => { cmp.set(confirmed.slice(0, 6).map((p) => p.product_id)); nav("/compare"); }}>
                <GitCompareArrows className="h-3.5 w-3.5" />Compare these {Math.min(confirmed.length, 6)}
              </Button>
            )}
          </div>
        )}

        {r.limitations.length > 0 && (
          <section aria-label="Limitations" className="rounded-xl border border-warn-line bg-warn-soft p-4">
            <h4 className="mb-2 flex items-center gap-1.5 text-2xs font-semibold uppercase tracking-[0.1em] text-warn"><AlertTriangle className="h-3.5 w-3.5" />Limitations &amp; missing information</h4>
            <ul className="list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-fg/90 marker:text-warn">{r.limitations.map((l, i) => <li key={i}>{l}</li>)}</ul>
          </section>
        )}

        {r.sources.length > 0 && (
          <section aria-label="Sources">
            <h4 className="label flex items-center gap-1.5"><FileText className="h-3.5 w-3.5" />Datasheet sources</h4>
            <ol className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface">
              {r.sources.map((c) => (
                <li key={c.n} id={`src-${id}-${c.n}`} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3.5 py-2.5 text-xs">
                  <span className="num grid h-5 min-w-5 place-items-center rounded-md bg-accent-soft px-1 text-2xs font-bold text-accent-strong">{c.n}</span>
                  <span className="font-medium">{c.product_name}</span>
                  <span className="text-muted">{c.source.attribute}: <span className="num font-medium text-fg">{c.source.value ?? "Not in catalog"}</span></span>
                  <span className="ml-auto"><SourceChip productId={c.product_id} source={c.source} /></span>
                </li>
              ))}
            </ol>
          </section>
        )}

        {!!r.follow_ups?.length && !r.clarification && (
          <div className="flex flex-wrap gap-2" aria-label="Suggested follow-up questions" role="group">
            {r.follow_ups.map((q) => <Button key={q} size="sm" onClick={() => onSend(q)}>{q}</Button>)}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2 border-t border-line pt-3">
          {r.confidence && r.confidence.level !== "not_applicable" && (
            <Badge tone={r.confidence.level === "high" ? "green" : r.confidence.level === "medium" ? "amber" : "red"} title={r.confidence.reasons.join("\n")}>{r.confidence.level[0].toUpperCase() + r.confidence.level.slice(1)} confidence</Badge>
          )}
          <Badge tone={g.tone} title={g.hint}>{g.tone === "green" && <BadgeCheck className="h-3 w-3" />}{g.label}</Badge>
          {r.model && r.grounding.status !== "deterministic" && <Badge title="Model used for understanding and wording">{r.model}</Badge>}
          <div className="ml-auto flex items-center gap-1">
            <button className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-2xs font-medium text-subtle transition hover:bg-sunken hover:text-fg" onClick={copy} aria-label="Copy answer">
              {copied ? <Check className="h-3 w-3 text-accent-strong" /> : <Copy className="h-3 w-3" />}{copied ? "Copied" : "Copy"}
            </button>
            <button className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-2xs font-medium text-subtle transition hover:bg-sunken hover:text-fg" aria-expanded={trace} onClick={() => setTrace((t) => !t)}>
              <Database className="h-3 w-3" />How this was answered<ChevronDown className={clsx("h-3 w-3 transition", trace && "rotate-180")} />
            </button>
          </div>
        </div>
        {trace && (
          <ol className="animate-fade-in space-y-0.5 rounded-xl bg-sunken p-3.5 font-mono text-2xs leading-relaxed text-muted">
            {r.trace.map((t, i) => <li key={i}>{i + 1}. {t}</li>)}
            {r.confidence?.reasons.map((x) => <li key={x} className="text-subtle">confidence: {x}</li>)}
            {r.grounding.checks.length > 0 && <li className="text-subtle">checks: {r.grounding.checks.join("; ")}</li>}
          </ol>
        )}
      </div>
    </div>
  );
}
