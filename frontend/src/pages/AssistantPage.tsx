import clsx from "clsx";
import { MessageSquarePlus, SendHorizontal, Trash2 } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { AssistantMessage } from "@/components/chat/AssistantMessage";
import { ChatError } from "@/components/chat/ChatError";
import { Badge, Button, Spinner } from "@/components/ui";
import { answerBody } from "@/lib/markdown";
import { newMessage, useConversations, type Message } from "@/hooks/useConversations";
import { useAsync } from "@/hooks/useAsync";
import { ApiError, api } from "@/services/api";
import type { ChatTurn } from "@/types/api";

export const SUGGESTIONS = [
  "Which NVIDIA Jetson module offers the highest AI performance?",
  "Compare Jetson Orin NX 16GB and AGX Orin 64GB",
  "Which products operate below -20°C?",
  "Recommend an industrial edge AI system supporting four GMSL2 camera inputs",
  "What is the price of Jetson AGX Orin 64GB?",
  "Which modules have at least 32 GB of memory and run under 40 W?",
];
const MAX = 1000;

function toHistory(msgs: Message[]): ChatTurn[] {
  return msgs.filter((m) => !m.error).map((m) => ({ role: m.role, content: m.role === "assistant" && m.response ? answerBody(m.response.answer).slice(0, 700) : m.content }));
}

export default function AssistantPage() {
  const { list, active, setActiveId, update, create, remove } = useConversations();
  const [text, setText] = useState("");
  const [loadingId, setLoadingId] = useState<string | null>(null); // conversation currently waiting for the assistant
  const loading = loadingId !== null;
  const loadingHere = loadingId === active.id;
  const endRef = useRef<HTMLDivElement>(null);
  const ctl = useRef<AbortController | null>(null);
  const status = useAsync((s) => api.assistantStatus(s), []);

  useEffect(() => () => ctl.current?.abort(), []);
  useEffect(() => { endRef.current?.scrollIntoView?.({ behavior: "smooth", block: "end" }); }, [active.messages.length, loading]);

  const send = useCallback(async (raw: string, base?: Message[]) => {
    const msg = raw.trim();
    if (!msg || loading) return;
    const convId = active.id;
    const prior = base ?? active.messages;
    const user = newMessage("user", msg);
    update(convId, (c) => ({ ...c, title: c.messages.length || base ? c.title : msg.slice(0, 48), messages: [...prior, user] }));
    setText("");
    setLoadingId(convId);
    ctl.current = new AbortController();
    try {
      const response = await api.chat(msg, toHistory(prior), ctl.current.signal);
      update(convId, (c) => ({ ...c, messages: [...c.messages, newMessage("assistant", response.answer, { response })] }));
    } catch (e) {
      if ((e as Error).name === "AbortError") return;
      const err = e instanceof ApiError ? e : new ApiError(0, "UNKNOWN", (e as Error).message);
      update(convId, (c) => ({ ...c, messages: [...c.messages, newMessage("assistant", err.message, { error: { code: err.code, message: err.message, retryAfter: err.retryAfter, status: err.status } })] }));
    } finally {
      setLoadingId(null);
    }
  }, [active, loading, update]);

  const retry = (idx: number) => {
    const userMsg = active.messages[idx - 1];
    if (userMsg?.role === "user") send(userMsg.content, active.messages.slice(0, idx - 1));
  };
  const submit = (e: FormEvent) => { e.preventDefault(); send(text); };
  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(text); } };
  const s = status.data;

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[15rem_minmax(0,1fr)]">
      <aside className="lg:sticky lg:top-24 lg:self-start">
        <Button className="mb-3 w-full" onClick={create}><MessageSquarePlus className="h-4 w-4" />New conversation</Button>
        <nav aria-label="Conversation history" className="flex gap-2 overflow-x-auto lg:block lg:space-y-1 lg:overflow-visible">
          {list.map((c) => (
            <div key={c.id} className={clsx("group flex min-w-[10rem] items-center justify-between rounded-lg px-3 py-2 text-sm lg:min-w-0", c.id === active.id ? "bg-ink-900 text-white" : "bg-white text-ink-700 ring-1 ring-ink-200 hover:ring-ink-300")}>
              <button className="min-w-0 flex-1 truncate text-left" onClick={() => setActiveId(c.id)} aria-current={c.id === active.id}>{c.title}</button>
              <button aria-label={`Delete conversation ${c.title}`} className="ml-2 opacity-60 hover:opacity-100" onClick={() => remove(c.id)}><Trash2 className="h-3.5 w-3.5" /></button>
            </div>
          ))}
        </nav>
        <p className="mt-3 hidden text-[11px] text-ink-400 lg:block">History is stored in this browser only.</p>
      </aside>

      <section className="flex min-h-[70vh] min-w-0 flex-col">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="text-2xl font-semibold sm:text-3xl">AI product assistant</h1>
            <p className="mt-1 text-sm text-ink-500">Ask in plain language. Answers are built only from the product catalog and cite datasheet pages.</p>
          </div>
          {status.loading ? <Spinner className="h-4 w-4" /> : status.error ? <Badge tone="red" title={status.error.message}>Backend offline</Badge>
            : s?.configured ? (s.model_available === true ? <Badge tone="green" title={s.message}>AI ready · {s.model}</Badge>
              : s.model_available === false ? <Badge tone="amber" title={s.message}>Model unavailable · {s.model}</Badge>
              : <Badge tone="neutral" title={s.message}>AI configured · availability not verified</Badge>)
            : <Badge tone="amber" title={s?.message}>AI not configured — catalog tools still work</Badge>}
        </div>

        <div className="card flex flex-1 flex-col">
          <div className="flex-1 space-y-5 overflow-y-auto p-4 sm:p-6" aria-live="polite" role="log" aria-label="Conversation">
            {active.messages.length === 0 && (
              <div className="py-6 sm:py-10">
                <p className="mb-1 text-lg font-semibold">What would you like to know?</p>
                <p className="mb-5 text-sm text-ink-500">Try one of these, or ask about any Jetson, IGX or partner system.</p>
                <div className="grid gap-2 sm:grid-cols-2">
                  {SUGGESTIONS.map((q) => (
                    <button key={q} onClick={() => send(q)} disabled={loading} className="rounded-lg border border-ink-200 bg-white p-3 text-left text-sm text-ink-700 transition hover:border-nv hover:bg-nv-tint disabled:opacity-50">{q}</button>
                  ))}
                </div>
              </div>
            )}
            {active.messages.map((m, i) => (
              <div key={m.id} className={clsx("flex", m.role === "user" && "justify-end")}>
                {m.role === "user" ? (
                  <div className="max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-sm bg-ink-900 px-4 py-2.5 text-sm text-white">{m.content}</div>
                ) : (
                  <div className="w-full max-w-3xl rounded-2xl rounded-tl-sm border border-ink-200 bg-white px-4 py-3 shadow-card">
                    {m.error ? <ChatError e={m.error} onRetry={() => retry(i)} /> : m.response && <AssistantMessage id={m.id} r={m.response} onSend={send} />}
                  </div>
                )}
              </div>
            ))}
            {loadingHere && (
              <div className="flex" role="status" aria-label="Assistant is working">
                <div className="flex items-center gap-3 rounded-2xl border border-ink-200 bg-white px-4 py-3 text-sm text-ink-500"><Spinner className="h-4 w-4" />Searching the catalog and checking sources…</div>
              </div>
            )}
            <div ref={endRef} />
          </div>
          <form onSubmit={submit} className="border-t border-ink-100 p-3 sm:p-4">
            <div className="flex items-end gap-2">
              <textarea aria-label="Message" rows={1} maxLength={MAX} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={onKey} disabled={loading}
                placeholder="Ask about performance, memory, power, temperature, I/O, or compare products…" className="input max-h-40 min-h-[2.5rem] resize-y" />
              <Button type="submit" variant="primary" disabled={loading || !text.trim()} aria-label="Send message"><SendHorizontal className="h-4 w-4" /><span className="hidden sm:inline">Send</span></Button>
            </div>
            <p className="mt-1.5 flex justify-between text-[11px] text-ink-400"><span>Enter to send · Shift+Enter for a new line</span><span>{text.length}/{MAX}</span></p>
          </form>
        </div>
      </section>
    </div>
  );
}
