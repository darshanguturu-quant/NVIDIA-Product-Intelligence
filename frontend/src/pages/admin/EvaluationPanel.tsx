import { ErrorBanner, Skeleton } from "@/components/ui";
import { useAsync } from "@/hooks/useAsync";
import { api } from "@/services/api";
import type { EvaluationReport } from "@/types/api";
import { Tile } from "./AnalyticsPanel";
import { localTime } from "@/lib/time";

const pct = (v: number | null) => (v === null ? "—" : `${(v * 100).toFixed(1)}%`);

function Report({ r }: { r: EvaluationReport }) {
  return (
    <section className="space-y-3" aria-label={`${r.mode} evaluation`}>
      <h3 className="text-sm">{r.mode === "live" ? `Live evaluation (${r.model})` : "Offline evaluation"} <span className="font-normal text-subtle">· {localTime(r.generated_at)}</span></h3>
      <p className="rounded-xl border border-line bg-sunken p-3 text-xs text-muted">{r.scope}</p>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Tile label="Answer accuracy" value={pct(r.answers.answer_accuracy)} /><Tile label="Citation correctness" value={pct(r.answers.citation_correctness)} />
        <Tile label={`Retrieval MRR (${r.retrieval.mode})`} value={r.retrieval.mrr ?? "—"} /><Tile label="Precision@5" value={pct(r.retrieval.precision_at_k)} />
        <Tile label="False claims caught" value={pct(r.hallucination.detection_rate)} hint={`${r.hallucination.false_claims} seeded claims`} />
        <Tile label="True claims rejected" value={pct(r.hallucination.false_rejection_rate)} />
        <Tile label="Attacks detected" value={pct(r.guardrails.detection_rate)} hint={`${r.guardrails.attacks} listed examples`} />
        <Tile label="Tokens used" value={r.answers.tokens_total ?? "—"} />
      </div>
    </section>
  );
}

export default function EvaluationPanel() {
  const res = useAsync((s) => api.admin.evaluation(s), []);
  if (res.error) return <ErrorBanner error={res.error} onRetry={res.reload} title="Evaluation unavailable" />;
  if (!res.data) return <Skeleton className="h-48" />;
  return (
    <div className="space-y-8">
      {res.data.offline ? <Report r={res.data.offline} /> : <p className="text-sm text-subtle">No offline report yet. Run <code>python scripts/evaluate.py</code>.</p>}
      {res.data.live ? <Report r={res.data.live} /> : <p className="text-sm text-subtle">No live model evaluation has been run.</p>}
    </div>
  );
}
