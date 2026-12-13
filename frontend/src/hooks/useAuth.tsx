import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { Spinner } from "@/components/ui";
import { setStorageScope } from "@/lib/storageScope";
import LoginPage from "@/pages/LoginPage";
import { api, asApiError } from "@/services/api";
import type { Me } from "@/types/api";

const C = createContext<Me | null>(null);
/** null when the identity could not be loaded (backend down): the app then behaves as an anonymous visitor. */
export const useMe = () => useContext(C);
/** A signed-in member of another company: NVIDIA-specific wording and suggestions must not be shown to them. */
export const useOtherOrg = () => { const me = useContext(C); return me?.is_default_org === false ? me : null; };

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<{ me: Me | null; signIn: boolean } | null>(null);
  useEffect(() => {
    const load = async (): Promise<{ me: Me | null; signIn: boolean }> => {
      try {
        const me = await api.me();
        return { me, signIn: false };
      } catch (e) {
        const err = asApiError(e);
        if (err.code === "SESSION_INVALID") { await api.logout().catch(() => undefined); return load(); }
        return { me: null, signIn: err.code === "AUTH_REQUIRED" };
      }
    };
    load().then((s) => {
      setStorageScope(s.me?.authenticated ? `${s.me.org_id}:${s.me.email}` : null);
      setState(s);
    });
  }, []);
  if (!state) return <div className="grid min-h-screen place-items-center"><Spinner /></div>;
  if (state.signIn) return <main className="mx-auto max-w-md px-4 py-16"><LoginPage /></main>;
  return <C.Provider value={state.me}>{children}</C.Provider>;
}
