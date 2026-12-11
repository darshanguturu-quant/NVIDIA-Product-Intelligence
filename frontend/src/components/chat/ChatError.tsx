import { Clock, PlugZap, RefreshCw, ServerCrash } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui";
import type { ChatError as E } from "@/hooks/useConversations";

/** Chat failures: the assistant needs Groq, but the deterministic pages keep working. */
export function ChatError({ e, onRetry }: { e: E; onRetry: () => void }) {
  const total = e.code === "LLM_RATE_LIMITED" && e.retryAfter ? Math.ceil(e.retryAfter) : 0;   // only count down when the backend gave a real figure
  const [left, setLeft] = useState(total);
  useEffect(() => {
    if (left <= 0) return;
    const t = setTimeout(() => setLeft((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [left]);

  const rate = e.code === "LLM_RATE_LIMITED";
  const notConfigured = e.code === "LLM_NOT_CONFIGURED";
  const offline = e.code === "NETWORK_ERROR";
  const Icon = rate ? Clock : notConfigured ? PlugZap : ServerCrash;
  const title = rate ? "Rate limit reached" : notConfigured ? "AI assistant not configured" : offline ? "Backend unavailable"
    : e.code === "LLM_TIMEOUT" ? "The AI service timed out" : e.code.startsWith("LLM_") ? "AI service unavailable" : "Request failed";
  return (
    <div role="alert" className="animate-scale-in rounded-xl border border-danger-line bg-danger-soft p-4 text-sm" data-testid="chat-error">
      <p className="flex items-center gap-2 font-semibold text-danger"><Icon className="h-4 w-4" />{title}</p>
      <p className="mt-1.5 text-fg/90">{e.message}</p>
      {rate && (
        <div className="mt-3">
          {total > 0 && <div className="h-1 overflow-hidden rounded-full bg-line"><div className="h-full rounded-full bg-warn transition-all duration-1000 ease-linear" style={{ width: `${Math.min(100, (left / total) * 100)}%` }} /></div>}
          <p className="mt-1.5 text-xs text-muted">{total === 0 ? "Please try again shortly." : left > 0 ? `You can retry in ${left}s.` : "You can retry now."} Free Groq accounts limit how many requests and tokens can be used per minute.</p>
        </div>
      )}
      <p className="mt-2 text-xs text-muted">No answer was generated — nothing was guessed. Error code: <code>{e.code}</code></p>
      {!offline && (
        <p className="mt-2 text-xs text-muted">The catalog does not need the AI service: use <Link className="font-semibold text-fg underline" to="/catalog">Catalog</Link>, <Link className="font-semibold text-fg underline" to="/compare">Compare</Link> or <Link className="font-semibold text-fg underline" to="/recommend">Recommend</Link>.</p>
      )}
      {notConfigured && <p className="mt-1 text-xs text-muted">Add <code>GROQ_API_KEY</code> to <code>backend/.env</code> and restart the backend.</p>}
      {e.code !== "LLM_NOT_CONFIGURED" && e.code !== "LLM_AUTH_FAILED" && (
        <Button size="sm" className="mt-3" onClick={onRetry} disabled={left > 0}><RefreshCw className="h-3.5 w-3.5" />{left > 0 ? `Retry in ${left}s` : "Retry"}</Button>
      )}
    </div>
  );
}
