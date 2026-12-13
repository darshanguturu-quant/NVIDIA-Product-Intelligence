import { useCallback, useEffect, useState } from "react";
import { scoped } from "@/lib/storageScope";
import type { ChatResponse } from "@/types/api";

export interface ChatError { code: string; message: string; retryAfter: number | null; status: number }
export interface Message {
  id: string;
  role: "user" | "assistant";
  content: string;
  response?: ChatResponse;
  error?: ChatError;
  createdAt: number;
}
export interface Conversation { id: string; title: string; updatedAt: number; messages: Message[] }

const KEY = "nvm.conversations.v1";
const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
export const newMessage = (role: Message["role"], content: string, extra: Partial<Message> = {}): Message =>
  ({ id: uid(), role, content, createdAt: Date.now(), ...extra });
const blank = (): Conversation => ({ id: uid(), title: "New conversation", updatedAt: Date.now(), messages: [] });

const validMsg = (m: unknown): m is Message => !!m && typeof m === "object" && ["user", "assistant"].includes((m as Message).role) && typeof (m as Message).id === "string" && typeof (m as Message).content === "string";
const validConv = (c: unknown): c is Conversation => !!c && typeof c === "object" && typeof (c as Conversation).id === "string"
  && typeof (c as Conversation).title === "string" && Array.isArray((c as Conversation).messages) && (c as Conversation).messages.every(validMsg);

/** Reads saved conversations; anything malformed (old schema, manual edits, corruption) is dropped instead of crashing the app. Most recent first. */
function load(): Conversation[] {
  try {
    const v = JSON.parse(localStorage.getItem(scoped(KEY)) ?? "[]");
    if (Array.isArray(v)) {
      const ok = v.filter(validConv).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
      if (ok.length) return ok;
    }
  } catch { /* ignore corrupt storage */ }
  return [blank()];
}

/** Product cards inside saved answers only need identity/labels; drop the heavy spec arrays so history fits the storage quota. */
function slim(c: Conversation): Conversation {
  return { ...c, messages: c.messages.map((m) => (m.response ? { ...m, response: { ...m.response, trace: [], products: m.response.products.map((p) => ({ ...p, key_specs: [], figures: [] })) } } : m)) };
}
function save(list: Conversation[]) {
  let keep = list.slice(0, 30);
  for (;;) { // on quota errors keep progressively fewer (newest) conversations instead of silently saving nothing
    try { localStorage.setItem(scoped(KEY), JSON.stringify(keep.map(slim))); return; } catch {
      if (keep.length <= 1) { try { localStorage.removeItem(scoped(KEY)); } catch { /* storage unavailable */ } return; }
      keep = keep.slice(0, Math.ceil(keep.length / 2));
    }
  }
}

/** If the user leaves the page while a question is in flight, record that on the saved conversation so it is not a silent dangling message. */
export function markCancelled(convId: string) {
  try {
    const v = JSON.parse(localStorage.getItem(scoped(KEY)) ?? "[]");
    if (!Array.isArray(v)) return;
    const c = v.find((x: Conversation) => x?.id === convId);
    if (!c || !Array.isArray(c.messages) || c.messages[c.messages.length - 1]?.role !== "user") return;
    c.messages.push({ id: uid(), role: "assistant", content: "Request cancelled.", createdAt: Date.now(),
      error: { code: "CANCELLED", message: "This question was interrupted because you left the page before the answer arrived.", retryAfter: null, status: 0 } });
    localStorage.setItem(scoped(KEY), JSON.stringify(v));
  } catch { /* storage unavailable */ }
}

/** Chat history kept in the browser only (no server-side storage). */
export function useConversations() {
  const [list, setList] = useState<Conversation[]>(load);
  const [activeId, setActiveId] = useState<string>(() => load()[0].id);
  useEffect(() => { save(list); }, [list]);
  const active = list.find((c) => c.id === activeId) ?? list[0];

  const update = useCallback((id: string, fn: (c: Conversation) => Conversation) =>
    setList((l) => l.map((c) => (c.id === id ? { ...fn(c), updatedAt: Date.now() } : c))), []);
  const create = useCallback(() => {
    const c = blank();
    setList((l) => [c, ...l.filter((x) => x.messages.length || x.id === activeId)]);
    setActiveId(c.id);
    return c.id;
  }, [activeId]);
  const remove = useCallback((id: string) => {
    setList((l) => { const n = l.filter((c) => c.id !== id); return n.length ? n : [blank()]; });
  }, []);
  useEffect(() => { if (!list.some((c) => c.id === activeId)) setActiveId(list[0].id); }, [list, activeId]);
  return { list, active, setActiveId, update, create, remove };
}
