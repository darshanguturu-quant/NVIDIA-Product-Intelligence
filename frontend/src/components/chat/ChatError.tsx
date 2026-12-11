import { Clock, PlugZap, RefreshCw, ServerCrash } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui";
import type { ChatError as E } from "@/hooks/useConversations";

/** Chat failures: the assistant needs Groq, but the deterministic pages keep working. */
export function ChatError({ e, onRetry }: { e: E; onRetry: () => void }) {
  const [left, setLeft] = useState(() => (e.code === "LLM_RATE_LIMITED" ? Math.ceil(e.retryAfter ?? 30) : 0));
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
    <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-900" data-testid="chat-error">
      <p className="flex items-center gap-2 font-semibold"><Icon className="h-4 w-4" />{title}</p>
      <p className="mt-1">{e.message}</p>
      {rate && <p className="mt-1 text-xs">{left > 0 ? `You can retry in ${left}s.` : "You can retry now."} Free Groq accounts limit how many requests and tokens can be used per minute.</p>}
      <p className="mt-1 text-xs text-red-700/80">No answer was generated — nothing was guessed. Error code: <code>{e.code}</code></p>
      {!offline && (
        <p className="mt-2 text-xs">The catalog does not need the AI service: use <Link className="font-semibold underline" to="/catalog">Catalog</Link>, <Link className="font-semibold underline" to="/compare">Compare</Link> or <Link className="font-semibold underline" to="/recommend">Recommend</Link>.</p>
      )}
      {notConfigured && <p className="mt-1 text-xs">Add <code>GROQ_API_KEY</code> to <code>backend/.env</code> and restart the backend.</p>}
      {e.code !== "LLM_NOT_CONFIGURED" && e.code !== "LLM_AUTH_FAILED" && (
        <Button size="sm" className="mt-3" onClick={onRetry} disabled={left > 0}><RefreshCw className="h-3.5 w-3.5" />{left > 0 ? `Retry in ${left}s` : "Retry"}</Button>
      )}
    </div>
  );
}
