import { useCallback, useEffect, useState } from "react";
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

function load(): Conversation[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    if (Array.isArray(v) && v.length) return v;
  } catch { /* ignore corrupt storage */ }
  return [blank()];
}

/** Chat history kept in the browser only (no server-side storage). */
export function useConversations() {
  const [list, setList] = useState<Conversation[]>(load);
  const [activeId, setActiveId] = useState<string>(() => load()[0].id);
  useEffect(() => {
    try { localStorage.setItem(KEY, JSON.stringify(list.slice(0, 30))); } catch { /* quota / private mode */ }
  }, [list]);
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
