import { useState, type FormEvent } from "react";
import { Badge, Button, ErrorBanner, Skeleton } from "@/components/ui";
import { useAsync } from "@/hooks/useAsync";
import { useMe } from "@/hooks/useAuth";
import { api, asApiError, type ApiError } from "@/services/api";
import type { AssistantSettings } from "@/types/api";

const FIELDS: [keyof AssistantSettings, string, number][] = [
  ["name", "Assistant name", 60], ["greeting", "Greeting", 300], ["scope_note", "What your catalog covers", 600], ["out_of_scope_reply", "Reply to off-topic questions", 400],
];

export default function TeamPanel() {
  const me = useMe();
  const users = useAsync((s) => api.admin.users(s), []);
  const [form, setForm] = useState({ email: "", password: "", role: "customer" });
  const [settings, setSettings] = useState<AssistantSettings>(me?.assistant ?? { name: "", greeting: "", scope_note: "", out_of_scope_reply: "" });
  const [error, setError] = useState<ApiError | null>(null);
  const [saved, setSaved] = useState("");
  const act = async (fn: () => Promise<unknown>, done = "") => {
    setError(null); setSaved("");
    try { await fn(); setSaved(done); users.reload(); } catch (e) { setError(asApiError(e)); }
  };
  const add = (e: FormEvent) => { e.preventDefault(); void act(async () => { await api.admin.addUser(form.email, form.password, form.role); setForm({ email: "", password: "", role: "customer" }); }, "User added."); };
  return (
    <div className="space-y-5">
      {error && <ErrorBanner error={error} />}
      {saved && <p role="status" className="text-sm text-accent-strong">{saved}</p>}
      <section className="surface p-5" aria-label="Team">
        <h3 className="mb-3 text-sm">People in {me?.org_name}</h3>
        {users.error && <ErrorBanner error={users.error} />}
        {!users.data ? <Skeleton className="h-16" /> : <ul className="divide-y divide-line text-sm">{users.data.map((u) => (
          <li key={u.id} className="flex flex-wrap items-center justify-between gap-2 py-2"><span>{u.email} <Badge>{u.role}</Badge> {!u.active && <Badge tone="red">deactivated</Badge>}</span>
            {u.email !== me?.email && <Button size="sm" onClick={() => act(() => api.admin.updateUser(u.id, { active: !u.active }))}>{u.active ? "Deactivate" : "Reactivate"}</Button>}</li>))}</ul>}
        <form onSubmit={add} className="mt-4 grid gap-2 sm:grid-cols-[1fr_1fr_auto_auto] sm:items-end">
          <label><span className="label">Email</span><input className="input" type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></label>
          <label><span className="label">Password (10+)</span><input className="input" type="password" autoComplete="new-password" minLength={10} required value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} /></label>
          <label><span className="label">Role</span><select className="input" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}><option value="customer">Customer</option><option value="admin">Admin</option></select></label>
          <Button type="submit">Add user</Button>
        </form>
      </section>
      <section className="surface space-y-3 p-5" aria-label="Assistant settings">
        <h3 className="text-sm">Assistant settings</h3>
        {FIELDS.map(([k, label, max]) => <label key={k} className="block"><span className="label">{label}</span><input className="input" maxLength={max} value={settings[k]} onChange={(e) => setSettings({ ...settings, [k]: e.target.value })} /></label>)}
        <Button variant="primary" onClick={() => act(() => api.admin.saveAssistant(settings), "Settings saved.")}>Save settings</Button>
      </section>
    </div>
  );
}
