/** Centralised API layer. Every network call in the app goes through here. */
import type {
  AssistantStatus, ChatResponse, ChatTurn, CompareResponse, FlagOut, Health, MetaFilters, ProductDetail,
  ProductList, ProductQueryParams, RecommendResponse, Requirements,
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
      headers: { Accept: "application/json", ...(init.body ? { "Content-Type": "application/json" } : {}), ...init.headers },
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
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let i: number;
    while ((i = buf.indexOf("\n\n")) >= 0) {
      const block = buf.slice(0, i);
      buf = buf.slice(i + 2);
      const ev = /^event: (.+)$/m.exec(block)?.[1];
      const raw = /^data: (.+)$/m.exec(block)?.[1];
      if (!ev || !raw) continue;
      const data = JSON.parse(raw);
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
  /** Original PDF served by the backend; most viewers honour #page=N. */
  datasheetUrl: (productId: string, page?: number) =>
    `${BASE}/datasheets/${encodeURIComponent(productId)}${page ? `#page=${page}` : ""}`,
};
