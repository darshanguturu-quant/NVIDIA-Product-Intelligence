import clsx from "clsx";
import { Check, Database, FileSearch, PenLine, ShieldCheck } from "lucide-react";
import type { StageEvent } from "@/services/api";

const STEPS = [
  { key: "understand", label: "Understanding your question", Icon: FileSearch },
  { key: "retrieve", label: "Searching the catalog", Icon: Database },
  { key: "write", label: "Writing from catalog evidence", Icon: PenLine },
  { key: "verify", label: "Verifying citations & numbers", Icon: ShieldCheck },
] as const;

/** Live pipeline progress: each step lights up as the backend actually reaches it (server-sent events). */
export function ProgressSteps({ events }: { events: StageEvent[] }) {
  const state = (k: string) => {
    if (events.some((e) => e.stage === k && e.status === "done")) return "done";
    if (events.some((e) => e.stage === k) || (events.length === 0 && k === "understand")) return "active";
    return "idle";
  };
  return (
    <div role="status" aria-label="Assistant is working" className="animate-fade-up surface w-full max-w-md p-4">
      <ol className="space-y-2.5">
        {STEPS.map((s) => {
          const st = state(s.key);
          const detail = events.find((e) => e.stage === s.key && e.status === "done")?.detail;
          return (
            <li key={s.key} className={clsx("flex items-center gap-3 text-sm transition-opacity", st === "idle" ? "opacity-40" : "opacity-100")}>
              <span className={clsx("grid h-6 w-6 shrink-0 place-items-center rounded-full border transition", st === "done" ? "border-accent bg-accent text-accent-on" : st === "active" ? "border-accent text-accent-strong" : "border-line text-subtle")}>
                {st === "done" ? <Check className="h-3.5 w-3.5" strokeWidth={3} /> : st === "active" ? <span className="h-2 w-2 animate-pulseDot rounded-full bg-accent" /> : <s.Icon className="h-3 w-3" />}
              </span>
              <span className={clsx(st === "active" && "font-medium")}>{s.label}{st === "active" && "…"}</span>
              {detail && st === "done" && <span className="num ml-auto truncate text-2xs text-subtle">{detail}</span>}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
