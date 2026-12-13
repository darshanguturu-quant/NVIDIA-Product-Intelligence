import { useState, type FormEvent } from "react";
import { Button, ErrorBanner, PageHeader, Spinner } from "@/components/ui";
import { useMe } from "@/hooks/useAuth";
import { api, asApiError, type ApiError } from "@/services/api";

export default function LoginPage() {
  const me = useMe();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setError(null);
    try { await api.login(email, password); window.location.assign("/"); }        // full reload: no state crosses accounts
    catch (x) { setError(asApiError(x)); setBusy(false); }
  };
  const signOut = async () => { await api.logout(); window.location.assign("/"); };
  if (me?.authenticated) {
    return (
      <div className="mx-auto max-w-md">
        <PageHeader eyebrow="Account" title="Signed in" subtitle={`${me.email} · ${me.org_name} · ${me.role}`} />
        <Button onClick={signOut}>Sign out</Button>
      </div>
    );
  }
  return (
    <div className="mx-auto max-w-md">
      <PageHeader eyebrow="Account" title="Sign in" subtitle="Accounts are created by your administrator." />
      <form onSubmit={submit} className="surface space-y-4 p-6">
        <label className="block"><span className="label">Email</span><input className="input" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        <label className="block"><span className="label">Password</span><input className="input" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} /></label>
        {error && <ErrorBanner error={error} title="Could not sign in" />}
        <Button type="submit" variant="primary" className="w-full" disabled={busy}>{busy && <Spinner className="h-4 w-4 text-accent-on" />}Sign in</Button>
      </form>
    </div>
  );
}
