import { useEffect, useState } from "react";
import { Badge, Button, ErrorBanner, Skeleton } from "@/components/ui";
import { useAsync } from "@/hooks/useAsync";
import { useMe } from "@/hooks/useAuth";
import { localTime } from "@/lib/time";
import { api, asApiError, type ApiError } from "@/services/api";
import type { DocumentVersion, PublishResult } from "@/types/api";

const TONE: Record<DocumentVersion["status"], "green" | "amber" | "red" | "blue"> = { extracted: "green", failed: "red", queued: "blue", processing: "amber" };

export default function DocumentsPanel() {
  const docs = useAsync((s) => api.admin.documents(s), []);
  const snaps = useAsync((s) => api.admin.snapshots(s), []);
  const [error, setError] = useState<ApiError | null>(null);
  const [preview, setPreview] = useState<PublishResult | null>(null);
  const [message, setMessage] = useState("");
  const hasRepositoryCatalog = useMe()?.is_default_org === true;
  const pending = docs.data?.some((d) => d.versions.some((v) => v.status === "queued" || v.status === "processing")) ?? false;
  useEffect(() => { if (!pending) return; const t = setInterval(docs.reload, 1500); return () => clearInterval(t); }, [pending, docs.reload]);

  const act = async (fn: () => Promise<unknown>) => {
    setError(null); setMessage("");
    try { await fn(); docs.reload(); snaps.reload(); } catch (e) { setError(asApiError(e)); }
  };
  const publish = () => act(async () => {
    const removes = preview?.removed.length ?? 0;
    const r = await api.admin.publish(removes > 0);
    setPreview(null); setMessage(`Published ${r.products} product(s).`);
  });
  return (
    <div className="space-y-5">
      <section className="surface flex flex-wrap items-center gap-3 p-4" aria-label="Upload">
        <label className="text-sm font-medium">Upload datasheet (PDF, 10 MB)
          <input type="file" accept="application/pdf,.pdf" className="ml-3 text-xs" onChange={(e) => { const f = e.target.files?.[0]; if (f) void act(() => api.admin.upload(f)); e.target.value = ""; }} /></label>
        <Button size="sm" onClick={() => act(() => api.admin.importBuiltin())}>Import repository datasheets</Button>
        <Button size="sm" variant="dark" onClick={() => act(async () => setPreview(await api.admin.preview()))}>Preview publish</Button>
        <p className="w-full text-xs text-subtle">Extraction is deterministic (no AI). Uploads change nothing until you publish.</p>
      </section>
      {error && <ErrorBanner error={error} />}
      {message && <p role="status" className="text-sm text-accent-strong">{message}</p>}
      {preview && (
        <section className="surface space-y-2 p-5 text-sm" aria-label="Publish preview">
          <p><b className="num">{preview.products}</b> product(s) · <span className="num">{preview.added.length}</span> added · <span className="num">{preview.changed.length}</span> changed · <span className="num">{preview.removed.length}</span> removed</p>
          {preview.removed.length > 0 && <p className="text-danger">Will remove: {preview.removed.join(", ")}</p>}
          <Button variant="primary" onClick={publish}>{preview.removed.length ? "Publish and remove those products" : "Publish"}</Button>
        </section>
      )}
      {docs.error && <ErrorBanner error={docs.error} onRetry={docs.reload} />}
      {!docs.data && docs.loading && <Skeleton className="h-40" />}
      {docs.data && (
        <section className="surface overflow-x-auto p-4" aria-label="Documents">
          {docs.data.length === 0 ? <p className="text-sm text-subtle">No documents under management yet.</p> : (
            <table className="w-full text-left text-sm">
              <thead className="text-2xs uppercase text-subtle"><tr><th className="py-1">File</th><th>Version</th><th>Status</th><th>Specs</th><th>Actions</th></tr></thead>
              <tbody>{docs.data.map((d) => {
                const v = d.versions[0];
                return (
                  <tr key={d.id} className="border-t border-line align-top">
                    <td className="py-2 pr-3"><a className="hover:text-accent-strong" href={api.admin.documentUrl(d.id, v.version)} target="_blank" rel="noreferrer">{d.filename}</a>
                      {v.problems.length > 0 && <ul className="mt-1 text-xs text-danger">{v.problems.map((p) => <li key={p}>{p}</li>)}</ul>}</td>
                    <td className="py-2">
                      {d.versions.length > 1 ? (
                        <select aria-label={`Version of ${d.filename}`} className="input w-auto py-1" value={d.publish_version ?? ""} onChange={(e) => act(() => api.admin.updateDocument(d.id, { selected_version: Number(e.target.value) }))}>
                          {d.versions.filter((x) => x.status === "extracted").map((x) => <option key={x.version} value={x.version}>v{x.version}</option>)}
                        </select>) : <span className="num">v{v.version}</span>}
                    </td>
                    <td className="py-2"><Badge tone={TONE[v.status]}>{v.status}</Badge> {d.archived && <Badge>archived</Badge>}</td>
                    <td className="num py-2">{v.spec_count ?? "—"}</td>
                    <td className="space-x-1 whitespace-nowrap py-2">
                      <Button size="sm" onClick={() => act(() => api.admin.reprocess(d.id))}>Reprocess</Button>
                      <Button size="sm" variant="ghost" onClick={() => act(() => api.admin.updateDocument(d.id, { archived: !d.archived }))}>{d.archived ? "Restore" : "Archive"}</Button>
                    </td>
                  </tr>);
              })}</tbody>
            </table>
          )}
        </section>
      )}
      {!!snaps.data?.length && (
        <section className="surface p-4 text-sm" aria-label="Published versions">
          <h3 className="mb-2 text-sm">Published catalog versions</h3>
          <ul className="divide-y divide-line">{snaps.data.map((s) => <li key={s.name} className="flex items-center justify-between gap-3 py-1.5"><span className="num text-xs">{localTime(s.created_at)} · {s.products} products</span>{s.active ? <Badge tone="green">active</Badge> : <Button size="sm" onClick={() => act(() => api.admin.activate(s.name))}>Activate</Button>}</li>)}
            {hasRepositoryCatalog && (
              <li className="flex items-center justify-between gap-3 py-1.5"><span className="text-xs">Original repository catalog</span>{snaps.data.some((s) => s.active) ? <Button size="sm" onClick={() => act(() => api.admin.activate("builtin"))}>Activate</Button> : <Badge tone="green">active</Badge>}</li>
            )}
          </ul>
        </section>
      )}
    </div>
  );
}
