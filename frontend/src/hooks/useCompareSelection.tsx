import { scoped } from "@/lib/storageScope";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

export const MAX_COMPARE = 6;
const KEY = "nvm.compare";
interface Ctx { ids: string[]; add: (id: string) => void; remove: (id: string) => void; toggle: (id: string) => void; set: (ids: string[]) => void; clear: () => void; has: (id: string) => boolean; full: boolean }
const C = createContext<Ctx | null>(null);

function load(): string[] {
  try { const v = JSON.parse(localStorage.getItem(scoped(KEY)) ?? "[]"); return Array.isArray(v) ? v.filter((x) => typeof x === "string").slice(0, MAX_COMPARE) : []; } catch { return []; }
}

export function CompareProvider({ children }: { children: ReactNode }) {
  const [ids, setIds] = useState<string[]>(load);
  useEffect(() => { try { localStorage.setItem(scoped(KEY), JSON.stringify(ids)); } catch { /* storage unavailable */ } }, [ids]);
  const add = useCallback((id: string) => setIds((s) => (s.includes(id) || s.length >= MAX_COMPARE ? s : [...s, id])), []);
  const remove = useCallback((id: string) => setIds((s) => s.filter((x) => x !== id)), []);
  const toggle = useCallback((id: string) => setIds((s) => (s.includes(id) ? s.filter((x) => x !== id) : s.length >= MAX_COMPARE ? s : [...s, id])), []);
  const set = useCallback((n: string[]) => setIds([...new Set(n)].slice(0, MAX_COMPARE)), []);
  const clear = useCallback(() => setIds([]), []);
  const value = useMemo(() => ({ ids, add, remove, toggle, set, clear, has: (id: string) => ids.includes(id), full: ids.length >= MAX_COMPARE }), [ids, add, remove, toggle, set, clear]);
  return <C.Provider value={value}>{children}</C.Provider>;
}
export function useCompareSelection() {
  const c = useContext(C);
  if (!c) throw new Error("CompareProvider missing");
  return c;
}
