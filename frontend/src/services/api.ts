/** Centralised API layer. Every network call in the app goes through here. */
import type {
  AssistantStatus, ChatResponse, ChatTurn, CompareResponse, FlagOut, Health, MetaFilters, ProductDetail,
  ProductList, ProductQueryParams, RecommendResponse, Requirements,
  Analytics, AssistantSettings, CompatibilityResponse, DocumentRecord, EvaluationReports, HybridSearchResponse, Me,
  ModulePairResponse, PublishResult, Snapshot, TeamUser,
} from "@/types/api";

const BASE = ((import.meta.env.VITE_API_BASE as string | undefined) ?? "") + "/api";

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: unknown,
  ) {
    super(message);
    this.name = "ApiError";
  }
  /** Seconds to wait before retrying (rate limits), if the backend said so. */
  get retryAfter(): number | null {
    const d = this.details as { retry_after_seconds?: number | null } | undefined;
    return typeof d?.retry_after_seconds === "number" ? d.retry_after_seconds : null;
  }
  get isLlmError() { return this.code.startsWith("LLM_"); }
  get isNetwork() { return this.code === "NETWORK_ERROR"; }
}

/** Any thrown value -> ApiError (so UI banners always have code/message). */
export function asApiError(e: unknown): ApiError {
  return e instanceof ApiError ? e : new ApiError(0, "UNKNOWN", (e as Error)?.message || "Unexpected error.");
}

export function toQuery(params: object): string {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params as Record<string, unknown>)) {
    if (v === undefined || v === null || v === "" || (Array.isArray(v) && v.length === 0)) continue;
    if (Array.isArray(v)) v.forEach((x) => sp.append(k, String(x)));
    else sp.set(k, String(v));
  }
  const s = sp.toString();
  return s ? `?${s}` : "";
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(BASE + path, {
      ...init,
      headers: { Accept: "application/json", ...(typeof init.body === "string" ? { "Content-Type": "application/json" } : {}), ...init.headers },
    });
  } catch (e) {
    if ((e as Error).name === "AbortError") throw e;
    throw new ApiError(0, "NETWORK_ERROR", "Cannot reach the backend API. Is the FastAPI server running on port 8000?");
  }
  const text = await res.text();
  let body: unknown = undefined;
  try { body = text ? JSON.parse(text) : undefined; } catch { /* non-JSON error page (e.g. proxy 502) */ }
  if (!res.ok) {
    const err = (body as { error?: { code: string; message: string; details?: unknown } } | undefined)?.error;
    if (err) throw new ApiError(res.status, err.code, err.message, err.details);
    const code = res.status === 502 || res.status === 504 || res.status === 503 ? "NETWORK_ERROR" : "HTTP_ERROR";
    throw new ApiError(res.status, code, code === "NETWORK_ERROR"
      ? "Cannot reach the backend API. Is the FastAPI server running on port 8000?" : `Request failed (HTTP ${res.status}).`);
  }
  return body as T;
}

const post = <T,>(path: string, data: unknown, signal?: AbortSignal) =>
  request<T>(path, { method: "POST", body: JSON.stringify(data), signal });

export interface StageEvent { stage: "understand" | "retrieve" | "write" | "verify"; status: "start" | "done"; detail: string }

/** POST /assistant/chat/stream: server-sent events. Resolves with the (already verified) ChatResponse. */
async function chatStream(message: string, history: ChatTurn[], onStage: (e: StageEvent) => void, signal?: AbortSignal): Promise<ChatResponse> {
  let res: Response;
  try {
    res = await fetch(BASE + "/assistant/chat/stream", { method: "POST", signal, headers: { "Content-Type": "application/json", Accept: "text/event-stream" },
      body: JSON.stringify({ message, history: history.slice(-8) }) });
  } catch (e) {
    if ((e as Error).name === "AbortError") throw e;
    throw new ApiError(0, "NETWORK_ERROR", "Cannot reach the backend API. Is the FastAPI server running on port 8000?");
  }
  if (!res.ok || !res.body) {
    const txt = await res.text().catch(() => "");
    let err: { code: string; message: string; details?: unknown } | undefined;
    try { err = JSON.parse(txt).error; } catch { /* not JSON */ }
    if (err) throw new ApiError(res.status, err.code, err.message, err.details);
    throw new ApiError(res.status, [502, 503, 504].includes(res.status) ? "NETWORK_ERROR" : "HTTP_ERROR",
      [502, 503, 504].includes(res.status) ? "Cannot reach the backend API. Is the FastAPI server running on port 8000?" : `Request failed (HTTP ${res.status}).`);
  }
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = "";
  const lost = () => new ApiError(0, "NETWORK_ERROR", "The connection to the backend was lost before the assistant finished.");
  for (;;) {
    let chunk: ReadableStreamReadResult<Uint8Array>;
    try { chunk = await reader.read(); } catch (e) { if ((e as Error).name === "AbortError") throw e; throw lost(); }
    if (chunk.done) break;
    buf += dec.decode(chunk.value, { stream: true }).replace(/\r\n?/g, "\n");   // tolerate CRLF from proxies
    let i: number;
    while ((i = buf.indexOf("\n\n")) >= 0) {
      const block = buf.slice(0, i);
      buf = buf.slice(i + 2);
      let ev = "", raw = "";
      for (const line of block.split("\n")) {                                        // line-based: also safe for U+2028/2029 in data
        if (line.startsWith("event:")) ev = line.slice(6).trim();
        else if (line.startsWith("data:")) raw += (raw ? "\n" : "") + line.slice(5).replace(/^ /, "");
      }
      if (!ev || !raw) continue;
      let data: any;
      try { data = JSON.parse(raw); } catch { throw new ApiError(0, "BAD_STREAM", "The assistant sent an unreadable response."); }
      if (ev === "stage") onStage(data as StageEvent);
      else if (ev === "result") return data as ChatResponse;
      else if (ev === "error") throw new ApiError(data.status ?? 500, data.error?.code ?? "UNKNOWN", data.error?.message ?? "The assistant failed.", data.error?.details);
    }
  }
  throw new ApiError(0, "NETWORK_ERROR", "The connection closed before the assistant finished.");
}

export const api = {
  chatStream,
  health: (signal?: AbortSignal) => request<Health>("/health", { signal }),
  meta: (signal?: AbortSignal) => request<MetaFilters>("/meta/filters", { signal }),
  products: (q: ProductQueryParams = {}, signal?: AbortSignal) =>
    request<ProductList>(`/products${toQuery({ limit: 100, ...q })}`, { signal }),
  product: (id: string, signal?: AbortSignal) => request<ProductDetail>(`/products/${encodeURIComponent(id)}`, { signal }),
  flags: (productId?: string, signal?: AbortSignal) => request<FlagOut[]>(`/flags${toQuery({ product_id: productId })}`, { signal }),
  compare: (ids: string[], signal?: AbortSignal) =>
    post<CompareResponse>("/compare", { product_ids: ids }, signal),
  recommend: (requirements: Requirements, opts: { limit?: number; include_partial?: boolean } = {}, signal?: AbortSignal) =>
    post<RecommendResponse>("/recommend", { requirements, limit: 8, include_partial: true, ...opts }, signal),
  assistantStatus: (signal?: AbortSignal) => request<AssistantStatus>("/assistant/status", { signal }),
  chat: (message: string, history: ChatTurn[], signal?: AbortSignal) =>
    post<ChatResponse>("/assistant/chat", { message, history: history.slice(-8) }, signal),
  me: (signal?: AbortSignal) => request<Me>("/auth/me", { signal }),
  login: (email: string, password: string) => post<Me>("/auth/login", { email, password }),
  signup: (email: string, password: string) => post<Me>("/auth/signup", { email, password }),
  logout: () => post<{ ok: boolean }>("/auth/logout", {}),
  hybridSearch: (query: string, requirements?: Requirements, signal?: AbortSignal) =>
    post<HybridSearchResponse>("/search/hybrid", { query, requirements, limit: 8 }, signal),
  checkRequirements: (product_id: string, requirements: Requirements) =>
    post<CompatibilityResponse>("/compatibility", { product_id, requirements }),
  modulePair: (a: string, b: string) => request<ModulePairResponse>(`/compatibility/modules${toQuery({ a, b })}`),
  admin: {
    analytics: (days: number, signal?: AbortSignal) => request<Analytics>(`/admin/analytics${toQuery({ days })}`, { signal }),
    evaluation: (signal?: AbortSignal) => request<EvaluationReports>("/admin/evaluation", { signal }),
    documents: (signal?: AbortSignal) => request<DocumentRecord[]>("/admin/documents", { signal }),
    upload: (file: File) => { const body = new FormData(); body.append("file", file); return request<DocumentRecord>("/admin/documents", { method: "POST", body }); },
    importBuiltin: () => post<{ added: number }>("/admin/documents/import-builtin", {}),
    reprocess: (id: number) => post<unknown>(`/admin/documents/${id}/reprocess`, {}),
    updateDocument: (id: number, patch: { archived?: boolean; selected_version?: number }) =>
      request<DocumentRecord>(`/admin/documents/${id}`, { method: "PATCH", body: JSON.stringify(patch) }),
    documentUrl: (id: number, version: number) => `${BASE}/admin/documents/${id}/versions/${version}/file`,
    preview: () => request<PublishResult>("/admin/catalog/preview"),
    publish: (confirm_removals: boolean) => post<PublishResult>("/admin/catalog/publish", { confirm_removals }),
    snapshots: (signal?: AbortSignal) => request<Snapshot[]>("/admin/catalog/snapshots", { signal }),
    activate: (name: string) => post<unknown>(`/admin/catalog/snapshots/${encodeURIComponent(name)}/activate`, {}),
    users: (signal?: AbortSignal) => request<TeamUser[]>("/admin/users", { signal }),
    addUser: (email: string, password: string, role: string) => post<TeamUser>("/admin/users", { email, password, role }),
    updateUser: (id: number, patch: { role?: string; active?: boolean }) =>
      request<TeamUser>(`/admin/users/${id}`, { method: "PATCH", body: JSON.stringify(patch) }),
    saveAssistant: (s: AssistantSettings) => request<AssistantSettings>("/admin/assistant-settings", { method: "PUT", body: JSON.stringify(s) }),
  },
  /** Original PDF served by the backend; most viewers honour #page=N. */
  datasheetUrl: (productId: string, page?: number) =>
    `${BASE}/datasheets/${encodeURIComponent(productId)}${page ? `#page=${page}` : ""}`,
};
