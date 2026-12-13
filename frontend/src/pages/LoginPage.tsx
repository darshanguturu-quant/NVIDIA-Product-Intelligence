import { useState, type FormEvent } from "react";
import { Button, ErrorBanner, PageHeader, Spinner } from "@/components/ui";
import { useMe } from "@/hooks/useAuth";
import { api, asApiError, type ApiError } from "@/services/api";

export default function LoginPage() {
  const me = useMe();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const [mismatch, setMismatch] = useState(false);
  const switchMode = () => { setCreating(!creating); setError(null); setMismatch(false); setPassword(""); setConfirm(""); };
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setError(null);
    if (creating && password !== confirm) { setMismatch(true); return; }
    setBusy(true);
    try { await (creating ? api.signup : api.login)(email, password); window.location.assign("/"); }        // full reload: no state crosses accounts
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
      <PageHeader eyebrow="Account" title={creating ? "Create account" : "Sign in"}
        subtitle={creating ? "Sign up to get a customer account." : me?.signup_enabled ? "Welcome back." : "Accounts are created by your administrator."} />
      <form onSubmit={submit} className="surface space-y-4 p-6">
        <label className="block"><span className="label">Email</span><input className="input" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        <label className="block"><span className="label">{creating ? "Password (10+ characters)" : "Password"}</span><input className="input" type="password" autoComplete={creating ? "new-password" : "current-password"} minLength={creating ? 10 : undefined} required value={password} onChange={(e) => { setPassword(e.target.value); setMismatch(false); }} /></label>
        {creating && <label className="block"><span className="label">Confirm password</span><input className="input" type="password" autoComplete="new-password" required value={confirm} onChange={(e) => { setConfirm(e.target.value); setMismatch(false); }} /></label>}
        {mismatch && <p role="alert" className="text-sm">The passwords do not match.</p>}
        {error && <ErrorBanner error={error} title={creating ? "Could not create the account" : "Could not sign in"} />}
        <Button type="submit" variant="primary" className="w-full" disabled={busy}>{busy && <Spinner className="h-4 w-4 text-accent-on" />}{creating ? "Create account" : "Sign in"}</Button>
      </form>
      {me?.signup_enabled && (
        <p className="mt-4 text-center text-sm">
          {creating ? "Already have an account?" : "New here?"}{" "}
          <button type="button" className="font-semibold underline" onClick={switchMode}>{creating ? "Sign in" : "Create an account"}</button>
        </p>
      )}
    </div>
  );
}
