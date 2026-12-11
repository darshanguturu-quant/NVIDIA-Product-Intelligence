import { render } from "@testing-library/react";
import type { ReactElement } from "react";
import { MemoryRouter } from "react-router-dom";
import { vi } from "vitest";
import { CompareProvider } from "@/hooks/useCompareSelection";

export function renderApp(ui: ReactElement, route = "/") {
  return render(<MemoryRouter initialEntries={[route]}><CompareProvider>{ui}</CompareProvider></MemoryRouter>);
}

export interface Call { method: string; url: string; body?: unknown }
type Handler = unknown | ((call: Call) => unknown | Promise<unknown>);
/** status as [status, body]. Keys: "GET /api/products" (path without query) or "GET /api/products?x" for exact. */
export function mockFetch(routes: Record<string, Handler>) {
  const calls: Call[] = [];
  const fn = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = (init?.method ?? "GET").toUpperCase();
    const call: Call = { method, url, body: init?.body ? JSON.parse(String(init.body)) : undefined };
    calls.push(call);
    const path = url.split("?")[0];
    const key = [`${method} ${url}`, `${method} ${path}`].find((k) => k in routes);
    if (!key) return new Response(JSON.stringify({ error: { code: "HTTP_ERROR", message: `unmocked ${method} ${url}` } }), { status: 599 });
    let r = routes[key];
    if (typeof r === "function") r = await (r as (c: Call) => unknown)(call);
    if (r instanceof Error) throw r;
    const [status, body] = Array.isArray(r) && typeof r[0] === "number" ? (r as [number, unknown]) : [200, r];
    return new Response(typeof body === "string" ? body : JSON.stringify(body), { status });
  });
  vi.stubGlobal("fetch", fn);
  return { calls, fn, last: (prefix: string) => [...calls].reverse().find((c) => c.url.includes(prefix)) };
}

/** Server-sent-events body for POST /assistant/chat/stream: pipeline stage events, then the final result. */
export function sse(result: unknown): string {
  const ev = (e: string, d: unknown) => `event: ${e}\ndata: ${JSON.stringify(d)}\n\n`;
  return [["understand", "start"], ["understand", "done"], ["retrieve", "start"], ["retrieve", "done"], ["write", "start"], ["write", "done"], ["verify", "done"]]
    .map(([stage, status]) => ev("stage", { stage, status, detail: "" })).join("") + ev("result", result);
}
