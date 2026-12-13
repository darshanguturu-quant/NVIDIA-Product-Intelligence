import clsx from "clsx";
import { ArrowUp, Filter, GitCompareArrows, MessageSquarePlus, Sparkles, Trophy, Trash2, Tag } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { AssistantMessage } from "@/components/chat/AssistantMessage";
import { ChatError } from "@/components/chat/ChatError";
import { ProgressSteps } from "@/components/chat/ProgressSteps";
import { Badge, Kbd, Spinner } from "@/components/ui";
import { answerBody } from "@/lib/markdown";
import { markCancelled, newMessage, useConversations, type Message } from "@/hooks/useConversations";
import { useAsync } from "@/hooks/useAsync";
import { useMe, useOtherOrg } from "@/hooks/useAuth";
import { api, asApiError, type StageEvent } from "@/services/api";
import type { ChatTurn } from "@/types/api";

export const SUGGESTIONS = [
  { q: "Which NVIDIA Jetson module offers the highest AI performance?", tag: "Rank", Icon: Trophy },
  { q: "Compare Jetson Orin NX 16GB and AGX Orin 64GB", tag: "Compare", Icon: GitCompareArrows },
  { q: "Which products operate below -20°C?", tag: "Filter", Icon: Filter },
  { q: "Recommend an industrial edge AI system supporting four GMSL2 camera inputs", tag: "Recommend", Icon: Sparkles },
  { q: "What is the price of Jetson AGX Orin 64GB?", tag: "Lookup", Icon: Tag },
  { q: "Which modules have at least 32 GB of memory and run under 40 W?", tag: "Filter", Icon: Filter },
];
const MAX = 1000;

function toHistory(msgs: Message[]): ChatTurn[] {
  return msgs.filter((m) => !m.error).map((m) => ({ role: m.role, content: m.role === "assistant" && m.response ? answerBody(m.response.answer).slice(0, 700) : m.content }));
}

function Avatar() {
  return <div aria-hidden className="mt-1 grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-accent text-accent-on shadow-glow"><svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round"><path d="M4 18V7l6 8V7M13 7h3a4.5 4.5 0 010 9h-3zM21 7v9" /></svg></div>;
}

export default function AssistantPage() {
  const { list, active, setActiveId, update, create, remove } = useConversations();
  const [text, setText] = useState("");
  const [loadingId, setLoadingId] = useState<string | null>(null); // conversation currently waiting for the assistant
  const [stages, setStages] = useState<StageEvent[]>([]);
  const [fresh, setFresh] = useState<Set<string>>(new Set());     // messages received this session -> animate reveal
  const loading = loadingId !== null;
  const loadingHere = loadingId === active.id;
  const endRef = useRef<HTMLDivElement>(null);
  const area = useRef<HTMLTextAreaElement>(null);
  const ctl = useRef<AbortController | null>(null);
  const assistant = useMe()?.assistant;
  const otherOrg = useOtherOrg();
  const status = useAsync((s) => api.assistantStatus(s), []);

  const inflight = useRef<string | null>(null);
  useEffect(() => () => { if (inflight.current) markCancelled(inflight.current); ctl.current?.abort(); }, []);   // leaving mid-question leaves a visible note, not a dangling message
  useEffect(() => { endRef.current?.scrollIntoView?.({ behavior: "smooth", block: "end" }); }, [active.messages.length, loadingHere, stages.length]);
  useEffect(() => { const a = area.current; if (a) { a.style.height = "auto"; a.style.height = Math.min(a.scrollHeight, 180) + "px"; } }, [text]);

  const send = useCallback(async (raw: string, base?: Message[]) => {
    const msg = raw.trim();
    if (!msg || loading) return;
    const convId = active.id;
    const prior = base ?? active.messages;
    const user = newMessage("user", msg);
    update(convId, (c) => ({ ...c, title: c.messages.length || base ? c.title : msg.slice(0, 48), messages: [...prior, user] }));
    setText("");
    setStages([]);
    setLoadingId(convId);
    ctl.current = new AbortController();
    inflight.current = convId;
    try {
      const response = await api.chatStream(msg, toHistory(prior), (e) => setStages((s) => [...s, e]), ctl.current.signal);
      const m = newMessage("assistant", response.answer, { response });
      setFresh((f) => new Set(f).add(m.id));
      update(convId, (c) => ({ ...c, messages: [...c.messages, m] }));
    } catch (e) {
      if ((e as Error).name === "AbortError") return;
      const err = asApiError(e);
      update(convId, (c) => ({ ...c, messages: [...c.messages, newMessage("assistant", err.message, { error: { code: err.code, message: err.message, retryAfter: err.retryAfter, status: err.status } })] }));
    } finally {
      inflight.current = null;
      setLoadingId(null);
    }
  }, [active, loading, update]);

  const retry = (idx: number) => {
    const userMsg = active.messages[idx - 1];
    // only the failed question/error pair is replaced (re-asked at the end); later exchanges are kept
    if (userMsg?.role === "user") send(userMsg.content, [...active.messages.slice(0, idx - 1), ...active.messages.slice(idx + 1)]);
  };
  const submit = (e: FormEvent) => { e.preventDefault(); send(text); };
  // Enter that confirms an IME (CJK) candidate must not send the half-typed message
  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(text); } };
  const s = status.data;
  const empty = active.messages.length === 0;

  const composer = (
    <form onSubmit={submit} className={clsx("surface relative z-10 p-2 shadow-pop transition focus-within:border-accent/60 focus-within:shadow-glow", empty ? "mx-auto max-w-3xl" : "")}>
      <textarea ref={area} aria-label="Message" rows={1} maxLength={MAX} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={onKey} disabled={loading}
        placeholder="Ask about performance, memory, power, temperature, I/O, or compare products…"
        className="block max-h-44 min-h-[3rem] w-full resize-none bg-transparent px-3 py-2.5 text-[15px] text-fg placeholder:text-subtle focus:outline-none disabled:opacity-60" />
      <div className="flex items-center justify-between gap-3 px-2 pb-1">
        {loading && !loadingHere && <p role="status" className="px-3 pb-1 text-2xs text-warn">Another conversation is still waiting for the assistant - you can send here once it finishes.</p>}
        <p className="hidden items-center gap-1.5 text-2xs text-subtle sm:flex"><Kbd>Enter</Kbd> to send <Kbd>Shift</Kbd>+<Kbd>Enter</Kbd> new line<span className="num ml-2">{text.length}/{MAX}</span></p>
        <button type="submit" disabled={loading || !text.trim()} aria-label="Send message"
          className="ml-auto grid h-9 w-9 place-items-center rounded-xl bg-accent text-accent-on transition hover:brightness-110 hover:shadow-glow active:scale-95 disabled:bg-sunken disabled:text-subtle disabled:shadow-none">
          {loading ? <Spinner className="h-4 w-4 text-subtle" /> : <ArrowUp className="h-4 w-4" strokeWidth={2.6} />}
        </button>
      </div>
    </form>
  );

  const badge = status.loading ? <Spinner className="h-4 w-4" /> : status.error ? <Badge tone="red" title={status.error.message}>Backend offline</Badge>
    : s?.configured ? (s.model_available === true ? <Badge tone="green" title={s.message}><span className="h-1.5 w-1.5 rounded-full bg-accent" />AI ready · {s.model}</Badge>
      : s.model_available === false ? <Badge tone="amber" title={s.message}>Model unavailable · {s.model}</Badge>
      : <Badge tone="neutral" title={s.message}>AI configured · availability not verified</Badge>)
    : <Badge tone="amber" title={s?.message}>AI not configured — catalog tools still work</Badge>;

  return (
    <div className="grid grid-cols-1 gap-8 lg:grid-cols-[14rem_minmax(0,1fr)]">
      <aside className="lg:sticky lg:top-24 lg:self-start">
        <button onClick={create} className={clsx("mb-3 w-full items-center justify-center gap-2 rounded-xl border border-line bg-surface px-3 py-2.5 text-sm font-medium transition hover:border-accent/60 hover:bg-sunken", empty ? "hidden lg:flex" : "flex")}><MessageSquarePlus className="h-4 w-4" />New conversation</button>
        <nav aria-label="Conversation history" className="flex gap-2 overflow-x-auto pb-1 lg:block lg:space-y-1 lg:overflow-visible">
          {list.filter((c) => c.messages.length > 0).map((c) => (
            <div key={c.id} className={clsx("group flex min-w-[10rem] items-center justify-between rounded-xl px-3 py-2 text-sm transition lg:min-w-0", c.id === active.id ? "bg-sunken font-medium text-fg ring-1 ring-line" : "text-muted hover:bg-sunken/70")}>
              <button className="min-w-0 flex-1 truncate text-left" onClick={() => setActiveId(c.id)} aria-current={c.id === active.id}>{c.title}</button>
              <button aria-label={`Delete conversation ${c.title}`} className="ml-2 text-subtle transition hover:text-danger max-lg:opacity-100 lg:opacity-0 lg:group-hover:opacity-100 lg:focus:opacity-100" onClick={() => remove(c.id)}><Trash2 className="h-3.5 w-3.5" /></button>
            </div>
          ))}
        </nav>
        <p className="mt-3 hidden text-2xs text-subtle lg:block">History is stored in this browser only.</p>
      </aside>

      <section className="min-w-0">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs text-muted"><span className="eyebrow">Grounded in datasheets</span></div>
          {badge}
        </div>

        {empty ? (
          <div className="relative pb-6 pt-4 text-center sm:pt-10">
            <div aria-hidden className="grid-bg pointer-events-none absolute inset-x-0 -top-24 h-[28rem] opacity-70" />
            <div aria-hidden className="aurora pointer-events-none absolute inset-x-0 -top-24 h-[28rem]" />
            <div className="relative animate-fade-up">
              <h1 className="mx-auto max-w-2xl text-4xl font-semibold leading-[1.08] tracking-tight sm:text-5xl"><span className="text-gradient">{assistant?.name || "AI product assistant"}</span></h1>
              <p className="mx-auto mt-4 max-w-xl text-base text-muted">Ask in plain language. Every answer is built from the product catalog and cites the datasheet and page behind each number.</p>
              <p className="mt-6 text-lg font-medium">{assistant?.greeting || "What would you like to know?"}</p>
              <div className="mt-6">{composer}</div>
              <div className="stagger mx-auto mt-8 grid max-w-3xl gap-2.5 text-left sm:grid-cols-2">
                {(otherOrg ? [] : SUGGESTIONS).map(({ q, tag, Icon }) => (
                  <button key={q} data-cursor="card" onClick={() => send(q)} disabled={loading} className="surface-interactive group flex items-start gap-3 p-4 text-left disabled:opacity-50">
                    <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-accent-soft text-accent-strong transition group-hover:bg-accent group-hover:text-accent-on"><Icon className="h-4 w-4" /></span>
                    <span><span className="eyebrow block">{tag}</span><span className="mt-0.5 block text-sm leading-snug">{q}</span></span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <div className="flex min-h-[60vh] flex-col">
            <div className="flex-1 space-y-8 pb-6" aria-live="polite" role="log" aria-label="Conversation">
              {active.messages.map((m, i) => (
                <div key={m.id} className={clsx("flex animate-fade-up gap-3", m.role === "user" && "justify-end")}>
                  {m.role === "user" ? (
                    <div className="max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-md bg-inverse px-4 py-2.5 text-[15px] text-on-inverse shadow-card dark:bg-raised dark:text-fg dark:ring-1 dark:ring-line-strong">{m.content}</div>
                  ) : (
                    <>
                      <Avatar />
                      <div className="min-w-0 max-w-3xl flex-1">
                        {m.error ? <ChatError e={m.error} onRetry={() => retry(i)} /> : m.response && <AssistantMessage id={m.id} r={m.response} onSend={send} animate={fresh.has(m.id)} />}
                      </div>
                    </>
                  )}
                </div>
              ))}
              {loadingHere && <div className="flex gap-3"><Avatar /><ProgressSteps events={stages} /></div>}
              <div ref={endRef} />
            </div>
            <div className="sticky bottom-[4.75rem] z-20 -mx-1 bg-gradient-to-t from-bg via-bg/95 to-transparent px-1 pb-2 pt-6 md:bottom-3">{composer}</div>
          </div>
        )}
      </section>
    </div>
  );
}
