/** Regression tests for defects found in the full code audit (each reproduces the original failing input). */
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ChatError } from "@/components/chat/ChatError";
import { AssistantMessage } from "@/components/chat/AssistantMessage";
import { ProductCard } from "@/components/product/ProductCard";
import { ErrorBoundary } from "@/components/ui/ErrorBoundary";
import { CompareProvider } from "@/hooks/useCompareSelection";
import { markCancelled, useConversations } from "@/hooks/useConversations";
import { Markdownish } from "@/lib/markdown";
import { ApiError, api, asApiError } from "@/services/api";
import { cursorStateFor } from "@/components/ui/CustomCursor";
import RecommendPage from "@/pages/RecommendPage";
import meta from "./fixtures/real/meta.json";
import productsTemp from "./fixtures/real/products_temp.json";
import recommendGmsl from "./fixtures/real/recommend_gmsl.json";
import chatRank from "./fixtures/mock-llm/chat_rank.json";
import chatRecommend from "./fixtures/mock-llm/chat_recommend.json";
import { mockFetch } from "./utils";

const KEY = "nvm.conversations.v1";
beforeEach(() => localStorage.clear());
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

const wrap = (ui: React.ReactElement) => render(<MemoryRouter><CompareProvider>{ui}</CompareProvider></MemoryRouter>);

// ───────────── persistence
function Probe() { const { list, active } = useConversations(); return <p data-testid="probe">{list.length}:{active.messages.length}</p>; }
describe("saved chat history", () => {
  it.each([["[1]"], ["[{}]"], ["[null]"], ['[{"id":"a","title":"t","messages":[1]}]'], ["{}"], ["not json"]])("survives corrupt storage %s", (raw) => {
    localStorage.setItem(KEY, raw);
    render(<Probe />);
    expect(screen.getByTestId("probe")).toHaveTextContent("1:0");               // falls back to one empty conversation, no crash
  });
  it("opens the most recently used conversation first", () => {
    const msg = (id: string) => ({ id, role: "user", content: id, createdAt: 1 });
    localStorage.setItem(KEY, JSON.stringify([{ id: "old", title: "old", updatedAt: 1, messages: [msg("a")] }, { id: "new", title: "new", updatedAt: 9, messages: [msg("a"), msg("b")] }]));
    render(<Probe />);
    expect(screen.getByTestId("probe")).toHaveTextContent("2:2");
  });
  it("keeps saving (fewer, newest chats) when the storage quota is hit instead of silently saving nothing", async () => {
    const big = (i: number) => ({ id: `c${i}`, title: `c${i}`, updatedAt: 100 - i, messages: [{ id: `m${i}`, role: "user", content: "x".repeat(1000), createdAt: 1 }] });
    localStorage.setItem(KEY, JSON.stringify(Array.from({ length: 10 }, (_, i) => big(i))));      // seed BEFORE the quota is imposed
    const orig = Storage.prototype.setItem;
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (this: Storage, k: string, v: string) { if (v.length > 5000) throw new DOMException("quota", "QuotaExceededError"); return orig.call(this, k, v); });
    render(<Probe />);
    await waitFor(() => { const saved = JSON.parse(localStorage.getItem(KEY) ?? "[]"); expect(saved.length).toBeGreaterThan(0); expect(saved.length).toBeLessThan(10); expect(saved[0].id).toBe("c0"); });
  });
  it("records an interrupted question instead of leaving a dangling user message", () => {
    localStorage.setItem(KEY, JSON.stringify([{ id: "c", title: "t", updatedAt: 1, messages: [{ id: "u", role: "user", content: "q", createdAt: 1 }] }]));
    markCancelled("c");
    const saved = JSON.parse(localStorage.getItem(KEY)!)[0].messages;
    expect(saved).toHaveLength(2);
    expect(saved[1].error).toMatchObject({ code: "CANCELLED" });
    markCancelled("c");                                                         // idempotent: last message is no longer the user's
    expect(JSON.parse(localStorage.getItem(KEY)!)[0].messages).toHaveLength(2);
  });
  it("does not store heavy spec arrays inside saved answers", async () => {
    const full = { id: "a", role: "assistant", content: "x", createdAt: 1, response: { ...chatRank, trace: ["t"] } };
    localStorage.setItem(KEY, JSON.stringify([{ id: "c", title: "t", updatedAt: 1, messages: [{ id: "u", role: "user", content: "q", createdAt: 1 }, full] }]));
    function Touch() { const { update } = useConversations(); return <button onClick={() => update("c", (c) => c)}>touch</button>; }
    render(<Touch />);
    await userEvent.click(screen.getByText("touch"));
    const saved = JSON.parse(localStorage.getItem(KEY)!)[0].messages[1].response;
    expect(saved.products.every((p: { key_specs: unknown[]; figures: unknown[] }) => p.key_specs.length === 0 && p.figures.length === 0)).toBe(true);
    expect(saved.trace).toEqual([]);
  });
});

// ───────────── streaming client
const streamOf = (chunks: string[]) => new Response(new ReadableStream({ start(c) { chunks.forEach((x) => c.enqueue(new TextEncoder().encode(x))); c.close(); } }), { status: 200 });
const ev = (e: string, d: unknown) => `event: ${e}\ndata: ${JSON.stringify(d)}\n\n`;
describe("SSE client", () => {
  const RES = { answer: "ok", intent: "x" };
  const run = (res: Response) => { vi.stubGlobal("fetch", vi.fn(async () => res)); const stages: string[] = []; return { p: api.chatStream("q", [], (e) => stages.push(e.stage)), stages }; };
  it("handles CRLF line endings", async () => {
    const { p, stages } = run(streamOf([ev("stage", { stage: "retrieve", status: "done", detail: "" }).replace(/\n/g, "\r\n"), ev("result", RES).replace(/\n/g, "\r\n")]));
    expect(await p).toMatchObject(RES); expect(stages).toEqual(["retrieve"]);
  });
  it("handles events split across arbitrary chunk boundaries (even mid-character)", async () => {
    const text = ev("result", { answer: "caf\u00e9 \u2013 64 GB" }); const bytes = new TextEncoder().encode(text);
    const parts = [bytes.slice(0, 20), bytes.slice(20, 41), bytes.slice(41)];
    const res = new Response(new ReadableStream({ start(c) { parts.forEach((x) => c.enqueue(x)); c.close(); } }));
    expect((await run(res).p).answer).toBe("caf\u00e9 \u2013 64 GB");
  });
  it("survives U+2028/U+2029 inside the JSON payload", async () => {
    const odd = "a" + String.fromCharCode(0x2028) + "b" + String.fromCharCode(0x2029) + "c";   // JSON.stringify leaves these literal
    expect((await run(streamOf([ev("result", { answer: odd })])).p).answer).toBe(odd);
  });
  it("reports a mid-stream network failure as NETWORK_ERROR, not a raw TypeError", async () => {
    const bad = new Response(new ReadableStream({ start(c) { c.enqueue(new TextEncoder().encode(ev("stage", { stage: "retrieve", status: "start", detail: "" }))); c.error(new TypeError("network error")); } }));
    await expect(run(bad).p).rejects.toMatchObject({ code: "NETWORK_ERROR" });
  });
  it("turns unreadable event data into a clear error", async () => {
    await expect(run(streamOf(["event: result\ndata: {not json\n\n"])).p).rejects.toMatchObject({ code: "BAD_STREAM" });
  });
  it("maps an error event and a premature close", async () => {
    await expect(run(streamOf([ev("error", { status: 429, error: { code: "LLM_RATE_LIMITED", message: "slow down", details: { retry_after_seconds: 5 } } })])).p).rejects.toMatchObject({ code: "LLM_RATE_LIMITED", retryAfter: 5 });
    await expect(run(streamOf([ev("stage", { stage: "understand", status: "start", detail: "" })])).p).rejects.toMatchObject({ code: "NETWORK_ERROR" });
  });
  it("asApiError wraps anything thrown", () => {
    expect(asApiError(new TypeError("x"))).toBeInstanceOf(ApiError);
    expect(asApiError("boom").code).toBe("UNKNOWN");
  });
});

// ───────────── presentational honesty
describe("honest UI states", () => {
  it("rate-limit notice never invents a countdown when the backend gave no figure", () => {
    const onRetry = vi.fn();
    wrap(<ChatError e={{ code: "LLM_RATE_LIMITED", message: "Groq rate limit reached (free tier).", retryAfter: null, status: 429 }} onRetry={onRetry} />);
    expect(screen.getByText(/Please try again shortly/)).toBeInTheDocument();
    expect(screen.queryByText(/retry in \d+s/i)).toBeNull();
    expect(screen.getByRole("button", { name: "Retry" })).toBeEnabled();
  });
  it("a cancelled question explains itself and offers retry", () => {
    wrap(<ChatError e={{ code: "CANCELLED", message: "This question was interrupted because you left the page before the answer arrived.", retryAfter: null, status: 0 }} onRetry={() => {}} />);
    expect(screen.getByText(/interrupted/)).toBeInTheDocument();
  });
  it("markdown: bold text keeps its citation; a citation with no matching source is plain text", async () => {
    const onCite = vi.fn();
    render(<Markdownish text="**64 GB [1]** and a stray [7]" onCite={onCite} valid={new Set([1])} />);
    await userEvent.click(screen.getByRole("button", { name: "Source 1" }));
    expect(onCite).toHaveBeenCalledWith(1);
    expect(screen.queryByRole("button", { name: "Source 7" })).toBeNull();
    expect(screen.getByText(/stray \[7\]/)).toBeInTheDocument();
  });
  it("error boundary shows a recovery screen instead of a blank page", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const Boom = () => { throw new Error("kaboom"); };
    render(<ErrorBoundary><Boom /></ErrorBoundary>);
    expect(screen.getByRole("alert")).toHaveTextContent("Something went wrong");
    expect(screen.getByText("kaboom")).toBeInTheDocument();
  });
});

describe("unverified products are never shown as confirmed", () => {
  const unverifiedCriteria = (id: string) => (productsTemp.criteria as Record<string, unknown[]>)[id].map((c) => ({ ...(c as object), status: "UNVERIFIED", detail: "Catalog does not list 'Min Operating Temp (device)'." }));
  it("product card with UNVERIFIED criteria is badged and uses 'could not be verified' wording", () => {
    const p = productsTemp.items[0] as never;
    wrap(<ProductCard p={p} criteria={unverifiedCriteria((productsTemp.items[0] as { product_id: string }).product_id) as never} />);
    expect(screen.getByText("Unverified")).toBeInTheDocument();
    expect(screen.getByLabelText("Why this is not confirmed")).toHaveTextContent("Could not be verified - not a confirmed match.");
    expect(screen.queryByLabelText("Why this matched")).toBeNull();
  });
  it("a confirmed card keeps the green 'Why this matched' list", () => {
    const p = productsTemp.items[0] as { product_id: string };
    wrap(<ProductCard p={p as never} criteria={(productsTemp.criteria as Record<string, unknown[]>)[p.product_id] as never} />);
    expect(screen.getByLabelText("Why this matched")).toBeInTheDocument();
    expect(screen.queryByText("Unverified")).toBeNull();
  });
  it("assistant candidates show their status; 'Compare these' only takes confirmed products", async () => {
    const r = { ...chatRecommend, product_statuses: Object.fromEntries(chatRecommend.products.map((p, i) => [p.product_id, i === 0 ? "CONFIRMED" : i === 1 ? "CONFIRMED" : "UNVERIFIED"])) };
    wrap(<AssistantMessage id="m" r={r as never} onSend={() => {}} />);
    expect(screen.getByText(/Candidates \(status shown/)).toBeInTheDocument();
    expect(screen.getAllByText("Unverified").length).toBe(chatRecommend.products.length - 2);
    expect(screen.getByRole("button", { name: /Compare these 2/ })).toBeInTheDocument();
  });
  it("a missing source value reads 'Not in catalog', never blank", () => {
    const r = { ...chatRank, sources: [{ ...chatRank.sources[0], source: { ...chatRank.sources[0].source, value: null } }] };
    wrap(<AssistantMessage id="m" r={r as never} onSend={() => {}} />);
    expect(within(screen.getByRole("region", { name: "Sources" })).getByText("Not in catalog")).toBeInTheDocument();
  });
});

// ───────────── recommendation page keeps every constraint the assistant extracted
describe("recommend page", () => {
  it("constraints without a form field are kept, shown, removable and sent with the form search", async () => {
    const withExtras = { ...chatRecommend, understanding: { ...chatRecommend.understanding, requirements: { category: ["system"], min_gmsl_inputs: 4, max_ram_gb: 16, min_temp_c_lt: -20, ai_metric: "AI_TOPS", ai_precision: "INT8" } } };
    const m = mockFetch({ "GET /api/meta/filters": meta, "POST /api/assistant/chat": withExtras, "POST /api/recommend": recommendGmsl });
    render(<MemoryRouter><CompareProvider><RecommendPage /></CompareProvider></MemoryRouter>);
    await userEvent.type(screen.getByLabelText("Describe your requirements"), "x");
    await userEvent.click(screen.getByRole("button", { name: "Find products" }));
    const box = await screen.findByLabelText("Constraints from the assistant");
    expect(box).toHaveTextContent("max_ram_gb = 16"); expect(box).toHaveTextContent("min_temp_c_lt = -20"); expect(box).toHaveTextContent("ai_precision = INT8");
    expect(screen.getByLabelText("Operates down to (°C)")).toHaveValue("");           // "below -20" is NOT silently turned into "at or below"
    await userEvent.click(screen.getByRole("button", { name: "Recommend from requirements" }));
    await waitFor(() => expect((m.last("/api/recommend")!.body as { requirements: Record<string, unknown> }).requirements).toMatchObject({ max_ram_gb: 16, min_temp_c_lt: -20, ai_precision: "INT8", min_gmsl_inputs: 4 }));
    await userEvent.click(within(box).getAllByRole("button")[0]);                      // each chip removes its own constraint
    expect(within(screen.getByLabelText("Constraints from the assistant")).getAllByRole("button")).toHaveLength(2);   // 3 chips - 1 removed
  });
  it("a new question clears the previous results so they cannot be mistaken for its answer", async () => {
    let n = 0;
    mockFetch({ "GET /api/meta/filters": meta, "POST /api/assistant/chat": () => (n++ === 0 ? chatRecommend : chatRank), "POST /api/recommend": recommendGmsl });
    render(<MemoryRouter><CompareProvider><RecommendPage /></CompareProvider></MemoryRouter>);
    await userEvent.type(screen.getByLabelText("Describe your requirements"), "gmsl");
    await userEvent.click(screen.getByRole("button", { name: "Find products" }));
    expect((await screen.findAllByTestId("recommendation")).length).toBeGreaterThan(0);
    await userEvent.click(screen.getByRole("button", { name: "Find products" }));
    await waitFor(() => expect(screen.queryAllByTestId("recommendation")).toHaveLength(0));
  });
  it("shows a hint for an orphan AI value instead of silently ignoring it", async () => {
    mockFetch({ "GET /api/meta/filters": meta });
    render(<MemoryRouter><CompareProvider><RecommendPage /></CompareProvider></MemoryRouter>);
    await userEvent.type(screen.getByLabelText("Min. AI performance"), "100");
    expect(screen.getByText(/Choose an AI metric/)).toBeInTheDocument();
  });
});

// ───────────── cursor edge cases
describe("cursor state", () => {
  it("disabled controls are idle whatever their type, and buttons-as-inputs are not text fields", () => {
    document.body.innerHTML = '<input id="d" disabled><input id="s" type="submit"><input id="f" type="file"><input id="t" type="search"><textarea id="x"></textarea><div id="e" contenteditable=""></div>';
    const $ = (id: string) => document.getElementById(id)!;
    expect(cursorStateFor($("d"))).toBe("idle");
    expect(cursorStateFor($("s"))).toBe("link");
    expect(cursorStateFor($("f"))).toBe("link");
    expect(cursorStateFor($("t"))).toBe("text");
    expect(cursorStateFor($("x"))).toBe("text");
    expect(cursorStateFor($("e"))).toBe("text");
    document.body.innerHTML = "";
  });
});

describe("numeric inputs", () => {
  it("says when a typed requirement is not applied instead of silently ignoring it", async () => {
    mockFetch({ "GET /api/meta/filters": meta });
    wrap(<RecommendPage />);
    await userEvent.type(screen.getByLabelText("Min. memory (GB)"), "32GB");
    expect(screen.getByRole("note")).toHaveTextContent("Not applied - enter a number only (no units): Min. memory.");
  });
});
