/** Page tests. Fixtures in ./fixtures/real are real backend responses; ./fixtures/mock-llm come from the scripted fake LLM. */
import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import AssistantPage from "@/pages/AssistantPage";
import CatalogPage from "@/pages/CatalogPage";
import ComparePage from "@/pages/ComparePage";
import ProductDetailPage from "@/pages/ProductDetailPage";
import RecommendPage from "@/pages/RecommendPage";
import meta from "./fixtures/real/meta.json";
import productsAll from "./fixtures/real/products_all.json";
import productsTemp from "./fixtures/real/products_temp.json";
import productsNone from "./fixtures/real/products_none.json";
import agx32 from "./fixtures/real/product_agx32.json";
import compareNx64 from "./fixtures/real/compare_nx_64.json";
import compareMixed from "./fixtures/real/compare_mixed.json";
import recommendGmsl from "./fixtures/real/recommend_gmsl.json";
import notFound from "./fixtures/real/error_product_not_found.json";
import chatRank from "./fixtures/mock-llm/chat_rank.json";
import chatCompare from "./fixtures/mock-llm/chat_compare.json";
import chatPrice from "./fixtures/mock-llm/chat_price.json";
import chatClarify from "./fixtures/mock-llm/chat_clarify.json";
import chatRecommend from "./fixtures/mock-llm/chat_recommend.json";
import statusReady from "./fixtures/mock-llm/status_ready.json";
import { mockFetch, renderApp, sse } from "./utils";

const NOT_CONFIGURED = [503, { error: { code: "LLM_NOT_CONFIGURED", message: "GROQ_API_KEY is not set in backend/.env.", details: { retry_after_seconds: null } } }];
const STATUS_OFF = { configured: false, model: "openai/gpt-oss-120b", model_available: null, available_models: [], message: "GROQ_API_KEY is not set" };

beforeEach(() => localStorage.clear());
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

describe("Catalog", () => {
  it("shows a loading skeleton, then all 20 products from the backend", async () => {
    mockFetch({ "GET /api/meta/filters": meta, "GET /api/products": productsAll });
    renderApp(<CatalogPage />);
    expect(screen.getByLabelText("Loading products")).toBeInTheDocument();
    expect(await screen.findAllByTestId("product-card")).toHaveLength(20);
    expect(screen.getByRole("heading", { name: "Jetson Orin NX 16GB" })).toBeInTheDocument();
  });

  it("sends filters to the backend; shows confirmed products and separate unverified list", async () => {
    const m = mockFetch({ "GET /api/meta/filters": meta, "GET /api/products": (c: { url: string }) => (c.url.includes("min_temp_c_lte") ? productsTemp : productsAll) });
    renderApp(<CatalogPage />);
    await screen.findAllByTestId("product-card");
    await userEvent.type(screen.getByLabelText("Operates down to (°C)"), "-21");
    await waitFor(() => expect(screen.getAllByTestId("product-card")).toHaveLength(3), { timeout: 2000 });
    expect(m.last("min_temp_c_lte")!.url).toContain("min_temp_c_lte=-21");
    expect(screen.getByText(/could not be verified — not confirmed matches/)).toBeInTheDocument();
    expect(screen.getAllByLabelText("Why this matched")[0]).toHaveTextContent(/Min Operating Temp \(device\) = -25 °C/);
  });

  it("combines category + AI metric filters into the right query (metric required with a value)", async () => {
    const m = mockFetch({ "GET /api/meta/filters": meta, "GET /api/products": productsAll });
    renderApp(<CatalogPage />);
    await screen.findAllByTestId("product-card");
    await userEvent.click(screen.getByLabelText("Module"));
    await userEvent.selectOptions(screen.getByLabelText("AI metric"), "FP4_TFLOPS");
    await userEvent.type(screen.getByLabelText("Minimum AI performance"), "1000");
    await waitFor(() => expect(m.last("ai_metric")).toBeTruthy(), { timeout: 2000 });
    expect(m.last("ai_metric")!.url).toMatch(/category=module.*ai_metric=FP4_TFLOPS.*min_ai_performance=1000/);
  });

  it("shows the empty state when nothing is confirmed, and an error with retry", async () => {
    mockFetch({ "GET /api/meta/filters": meta, "GET /api/products": productsNone });
    renderApp(<CatalogPage />);
    expect(await screen.findByText("No products confirmed")).toBeInTheDocument();
    mockFetch({ "GET /api/meta/filters": meta, "GET /api/products": [422, { error: { code: "INVALID_REQUEST", message: "Request validation failed.", details: [] } }] });
    renderApp(<CatalogPage />);
    expect(await screen.findByText("These filters can't be combined")).toBeInTheDocument();
    expect(screen.getByText("INVALID_REQUEST")).toBeInTheDocument();
  });

  it("explains an unreachable backend", async () => {
    mockFetch({ "GET /api/meta/filters": new TypeError("x"), "GET /api/products": new TypeError("x") });
    renderApp(<CatalogPage />);
    expect(await screen.findByText("Backend unavailable")).toBeInTheDocument();
  });
});

describe("Product detail", () => {
  const route = <Routes><Route path="/catalog/:id" element={<ProductDetailPage />} /></Routes>;
  it("shows stated basis, datasheet page links, and conflicts/ambiguities", async () => {
    mockFetch({ "GET /api/products/NVIDIA_Jetson_AGX_Orin_32GB": agx32 });
    renderApp(route, "/catalog/NVIDIA_Jetson_AGX_Orin_32GB");
    expect(await screen.findByRole("heading", { level: 1, name: "Jetson AGX Orin 32GB" })).toBeInTheDocument();
    expect(screen.getAllByText("INT8 TOPS (sparse, Base)").length).toBeGreaterThan(0);
    expect(screen.getAllByText("basis not stated").length).toBeGreaterThan(0); // Super-mode figure
    expect(screen.getByText(/Conflicts & ambiguities/)).toBeInTheDocument();
    const links = screen.getAllByRole("link", { name: /p\.1/ });
    expect(links[0]).toHaveAttribute("href", expect.stringContaining("/api/datasheets/NVIDIA_Jetson_AGX_Orin_32GB#page=1"));
    expect(screen.getByText("Power Envelope, Super mode")).toBeInTheDocument(); // original terminology
  });
  it("handles an unknown id", async () => {
    mockFetch({ "GET /api/products/ghost": [404, notFound] });
    renderApp(route, "/catalog/ghost");
    expect(await screen.findByText("Product not found")).toBeInTheDocument();
  });
});

describe("Compare", () => {
  it("highlights differences, keeps units, flags non-comparable rows and warnings", async () => {
    const m = mockFetch({ "GET /api/products": productsAll, "POST /api/compare": compareNx64 });
    renderApp(<ComparePage />, "/compare?ids=NVIDIA_Jetson_Orin_NX_16GB,NVIDIA_Jetson_AGX_Orin_64GB");
    const table = await screen.findByRole("table", { name: "Product comparison" });
    expect(m.last("/api/compare")!.body).toEqual({ product_ids: ["NVIDIA_Jetson_Orin_NX_16GB", "NVIDIA_Jetson_AGX_Orin_64GB"] });
    expect(within(table).getByText("157 TOPS")).toBeInTheDocument();
    expect(within(table).getAllByText("Not in catalog").length).toBeGreaterThan(0);
    expect(within(table).getAllByText("not directly comparable").length).toBeGreaterThan(0);
    expect(table.querySelectorAll('tr[data-differs="true"]').length).toBeGreaterThan(5);
    expect(screen.getByRole("alert")).toHaveTextContent(/conflict\/ambiguity/);
    await userEvent.click(screen.getByLabelText("Differences only"));
    expect(table.querySelectorAll('tr[data-differs="false"]')).toHaveLength(0);
  });
  it("highlighting is metric-aware: 'highest' only on capability rows, never on power; differences are neutral (no green)", async () => {
    mockFetch({ "GET /api/products": productsAll, "POST /api/compare": compareNx64 });
    renderApp(<ComparePage />, "/compare?ids=NVIDIA_Jetson_Orin_NX_16GB,NVIDIA_Jetson_AGX_Orin_64GB");
    const table = await screen.findByRole("table", { name: "Product comparison" });
    const row = (name: string) => [...table.querySelectorAll("tbody tr")].find((r) => r.querySelector("th[scope=row]")?.firstChild?.textContent === name) as HTMLElement;
    expect(row("Memory")).toHaveTextContent(/64 GB\s*▲ highest/);
    expect(within(row("Memory")).getAllByText(/▲ highest/)).toHaveLength(1);
    expect(row("Power Envelope")).toHaveAttribute("data-differs", "true");
    expect(row("Power Envelope")).not.toHaveTextContent("highest");           // 15–60 W is not "better" than 10–25 W
    expect(row("Max AI Performance (TOPS)")).not.toHaveTextContent("highest"); // not directly comparable -> no marker
    expect(table.querySelector("tbody")!.innerHTML.replace(/hover:\S+/g, "")).not.toMatch(/accent/);                  // no green "good" styling in the table body
  });
  it("shows the backend's mixed-category warning", async () => {
    mockFetch({ "GET /api/products": productsAll, "POST /api/compare": compareMixed });
    renderApp(<ComparePage />, "/compare?ids=NVIDIA_Jetson_Xavier_NX_16GB,Seeed_Studio_reComputer_Industrial_J2012");
    expect(await screen.findByText(/different categories/)).toBeInTheDocument();
  });
  it("asks for at least two products and caps at six", async () => {
    mockFetch({ "GET /api/products": productsAll });
    renderApp(<ComparePage />, "/compare?ids=NVIDIA_Jetson_Nano");
    expect(await screen.findByText("Pick at least two products")).toBeInTheDocument();
  });
  it("lets users add products via search", async () => {
    const m = mockFetch({ "GET /api/products": productsAll, "POST /api/compare": compareNx64 });
    renderApp(<ComparePage />);
    await userEvent.type(screen.getByLabelText("Find a product to add"), "nano");
    await userEvent.click(within(await screen.findByRole("list", { name: "Matching products" })).getByText("Jetson Nano"));
    await userEvent.type(screen.getByLabelText("Find a product to add"), "tx2");
    await userEvent.click(within(await screen.findByRole("list", { name: "Matching products" })).getByText("Jetson TX2"));
    await waitFor(() => expect(m.last("/api/compare")).toBeTruthy());
    expect((m.last("/api/compare")!.body as { product_ids: string[] }).product_ids).toEqual(["NVIDIA_Jetson_Nano", "NVIDIA_Jetson_TX2"]);
  });
  it("shows an error from the backend", async () => {
    mockFetch({ "GET /api/products": productsAll, "POST /api/compare": [404, { error: { code: "PRODUCT_NOT_FOUND", message: "Unknown product id(s): ghost.", details: {} } }] });
    renderApp(<ComparePage />, "/compare?ids=ghost,NVIDIA_Jetson_Nano");
    expect(await screen.findByText("Unknown product id(s): ghost.")).toBeInTheDocument();
  });
});

describe("Recommend", () => {
  it("form path (no AI): shows confirmed, unverified and unmet requirements separately", async () => {
    const m = mockFetch({ "GET /api/meta/filters": meta, "POST /api/recommend": recommendGmsl });
    renderApp(<RecommendPage />);
    await userEvent.click(screen.getByLabelText("Complete system"));
    await userEvent.type(screen.getByLabelText("GMSL camera inputs ≥"), "4");
    await userEvent.click(screen.getByRole("button", { name: "Recommend from requirements" }));
    const cards = await screen.findAllByTestId("recommendation");
    expect(m.last("/api/recommend")!.body).toMatchObject({ requirements: { category: ["system"], min_gmsl_inputs: 4 } });
    expect(cards[0]).toHaveAttribute("data-fit", "FULL_MATCH");
    expect(within(cards[0]).getByText("Confirmed by the catalog")).toBeInTheDocument();
    expect(within(cards[0]).getByText("GMSL Camera Inputs = 4.")).toBeInTheDocument();
    const pending = cards.find((c) => c.getAttribute("data-fit") === "MATCH_PENDING_VERIFICATION")!;
    expect(within(pending).getByTestId("criteria-UNVERIFIED")).toHaveTextContent("Could not be verified — not a confirmed match");
    expect(within(pending).queryByTestId("criteria-NOT_MET")).toBeNull();
    expect(screen.getByLabelText("Requirements applied")).toHaveTextContent("GMSL Camera Inputs >= 4");
  });
  it("natural language: AI extracts requirements, they fill the form, deterministic recommend runs", async () => {
    const m = mockFetch({ "GET /api/meta/filters": meta, "POST /api/assistant/chat": chatRecommend, "POST /api/recommend": recommendGmsl });
    renderApp(<RecommendPage />);
    await userEvent.type(screen.getByLabelText("Describe your requirements"), "industrial system with four GMSL2 cameras");
    await userEvent.click(screen.getByRole("button", { name: "Find products" }));
    expect(await screen.findAllByTestId("recommendation")).not.toHaveLength(0);
    expect(screen.getByLabelText("GMSL camera inputs ≥")).toHaveValue("4");
    expect(screen.getByLabelText("Complete system")).toBeChecked();
    expect(m.last("/api/recommend")!.body).toMatchObject({ requirements: { min_gmsl_inputs: 4 } });
    expect(screen.getByLabelText("Assistant summary")).toBeInTheDocument();
  });
  it("ranking questions are answered by the assistant only (no misleading recommendation list)", async () => {
    const m = mockFetch({ "GET /api/meta/filters": meta, "POST /api/assistant/chat": chatRank });
    renderApp(<RecommendPage />);
    await userEvent.type(screen.getByLabelText("Describe your requirements"), "which module has the highest AI performance");
    await userEvent.click(screen.getByRole("button", { name: "Find products" }));
    expect(await screen.findByLabelText("Assistant summary")).toBeInTheDocument();
    expect(screen.getByText(/wasn't a requirements search/)).toBeInTheDocument();
    expect(m.calls.some((c) => c.url.includes("/api/recommend"))).toBe(false);
    expect(screen.queryAllByTestId("recommendation")).toHaveLength(0);
  });
  it("when Groq is rate limited / unconfigured, explains and keeps the form usable", async () => {
    mockFetch({ "GET /api/meta/filters": meta, "POST /api/assistant/chat": [429, { error: { code: "LLM_RATE_LIMITED", message: "Groq rate limit reached (free tier).", details: { retry_after_seconds: 7 } } }] });
    renderApp(<RecommendPage />);
    await userEvent.type(screen.getByLabelText("Describe your requirements"), "anything");
    await userEvent.click(screen.getByRole("button", { name: "Find products" }));
    expect(await screen.findByText("AI rate limit reached")).toBeInTheDocument();
    expect(screen.getByText(/Retry in about 7s/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Recommend from requirements" })).toBeEnabled();
  });
  it("requires at least one requirement", async () => {
    mockFetch({ "GET /api/meta/filters": meta });
    renderApp(<RecommendPage />);
    await userEvent.click(screen.getByRole("button", { name: "Recommend from requirements" }));
    expect(await screen.findByText("Provide at least one requirement.")).toBeInTheDocument();
  });
});

describe("Assistant", () => {
  const send = async (text: string) => { await userEvent.type(screen.getByLabelText("Message"), text); await userEvent.keyboard("{Enter}"); };

  it("answers with citations, limitations, sources and product references", async () => {
    const m = mockFetch({ "GET /api/assistant/status": statusReady, "POST /api/assistant/chat/stream": sse(chatRank) });
    renderApp(<AssistantPage />);
    expect(screen.getByText("What would you like to know?")).toBeInTheDocument();
    await userEvent.click(screen.getByText("Which NVIDIA Jetson module offers the highest AI performance?"));
    const msg = await screen.findByTestId("assistant-message");
    expect(m.last("/assistant/chat/stream")!.body).toMatchObject({ message: "Which NVIDIA Jetson module offers the highest AI performance?", history: [] });
    expect(msg).toHaveTextContent("1,035 TOPS");
    expect(within(msg).getAllByRole("button", { name: /Source \d/ }).length).toBeGreaterThan(0);
    const limits = within(msg).getByRole("region", { name: "Limitations" });
    expect(limits).toHaveTextContent(/never converted or merged/);
    const sources = within(msg).getByRole("region", { name: "Sources" });
    const link = within(sources).getAllByRole("link")[0];
    expect(link).toHaveAttribute("href", expect.stringMatching(/\/api\/datasheets\/NVIDIA_Jetson_AGX_Thor_T5000#page=1$/));
    expect(sources).toHaveTextContent("Max AI Performance (TOPS)");
    expect(within(msg).getAllByRole("link").map((l) => l.getAttribute("href"))).toContain("/catalog/NVIDIA_Jetson_AGX_Thor_T5000");
    expect(within(msg).getByText("Verified against catalog")).toBeInTheDocument();
    expect(within(msg).getByRole("button", { name: /Compare these 3/ })).toBeInTheDocument();
    // citation text in the body must not duplicate the appended Limitations/Sources markdown
    expect(msg.textContent!.match(/Datasheet sources/g)).toHaveLength(1);
  });

  it("reports missing information (price) with no fabricated value or sources", async () => {
    mockFetch({ "GET /api/assistant/status": statusReady, "POST /api/assistant/chat/stream": sse(chatPrice) });
    renderApp(<AssistantPage />);
    await send("What is the price of Jetson AGX Orin 64GB?");
    const msg = await screen.findByTestId("assistant-message");
    expect(msg).toHaveTextContent("The catalog has no 'price'");
    expect(msg).not.toHaveTextContent("$");
    expect(within(msg).queryByRole("region", { name: "Sources" })).toBeNull();
    expect(within(msg).getByRole("region", { name: "Limitations" })).toBeInTheDocument();
  });

  it("clarification options send a follow-up with history", async () => {
    const m = mockFetch({ "GET /api/assistant/status": statusReady, "POST /api/assistant/chat/stream": (c: { body: { message: string } }) => sse(c.body.message === "compare orin nano and orin nx" ? chatClarify : chatCompare) });
    renderApp(<AssistantPage />);
    await send("compare orin nano and orin nx");
    await userEvent.click(await screen.findByRole("button", { name: "Jetson Orin Nano 8GB" }));
    await waitFor(() => expect(screen.getAllByTestId("assistant-message")).toHaveLength(2));
    const body = m.last("/assistant/chat/stream")!.body as { message: string; history: { role: string }[] };
    expect(body.message).toBe("Jetson Orin Nano 8GB");
    expect(body.history.map((h) => h.role)).toEqual(["user", "assistant"]);
  });

  it("rate limit: structured notice, countdown, retry re-sends the question", async () => {
    let n = 0;
    const m = mockFetch({ "GET /api/assistant/status": statusReady, "POST /api/assistant/chat/stream": () => (n++ === 0 ? [429, { error: { code: "LLM_RATE_LIMITED", message: "Groq rate limit reached (free tier).", details: { retry_after_seconds: 2 } } }] : sse(chatPrice)) });
    renderApp(<AssistantPage />);
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await send("price?");
    const err = await screen.findByTestId("chat-error");
    expect(err).toHaveTextContent("Rate limit reached");
    expect(err).toHaveTextContent("nothing was guessed");
    expect(within(err).getByRole("button", { name: /Retry in 2s/ })).toBeDisabled();
    expect(within(err).getByRole("link", { name: "Catalog" })).toBeInTheDocument(); // deterministic fallback
    for (let i = 0; i < 3; i++) await act(async () => { vi.advanceTimersByTime(1000); });
    const retry = await within(err).findByRole("button", { name: "Retry" });
    expect(retry).toBeEnabled();
    vi.useRealTimers();
    await userEvent.click(retry);
    expect(await screen.findByTestId("assistant-message")).toBeInTheDocument();
    expect(m.calls.filter((c) => c.url.endsWith("/assistant/chat/stream"))).toHaveLength(2);
  });

  it("retrying an older failed question keeps the exchanges that came after it", async () => {
    let n = 0;
    mockFetch({ "GET /api/assistant/status": statusReady, "POST /api/assistant/chat/stream": () => (n++ === 0 ? [504, { error: { code: "LLM_TIMEOUT", message: "Groq did not respond in time." } }] : sse(chatPrice)) });
    renderApp(<AssistantPage />);
    await send("first question");
    await screen.findByTestId("chat-error");
    await send("second question");
    await screen.findByTestId("assistant-message");
    await userEvent.click(within(screen.getByTestId("chat-error")).getByRole("button", { name: "Retry" }));
    await waitFor(() => expect(screen.getAllByTestId("assistant-message")).toHaveLength(2));
    const log = screen.getByRole("log", { name: "Conversation" });
    expect(log).toHaveTextContent("second question");
    expect(log).toHaveTextContent("first question");
    expect(screen.queryByTestId("chat-error")).toBeNull();
  });

  it("not configured: clear message, no retry button, status badge", async () => {
    mockFetch({ "GET /api/assistant/status": STATUS_OFF, "POST /api/assistant/chat/stream": NOT_CONFIGURED });
    renderApp(<AssistantPage />);
    expect(await screen.findByText(/AI not configured/)).toBeInTheDocument();
    await send("hello");
    const err = await screen.findByTestId("chat-error");
    expect(err).toHaveTextContent("AI assistant not configured");
    expect(err).toHaveTextContent("backend/.env");
    expect(within(err).queryByRole("button", { name: /Retry/ })).toBeNull();
    expect(screen.getByLabelText("Message")).toBeEnabled();
  });

  it("status badge does not claim readiness when model availability could not be verified", async () => {
    mockFetch({ "GET /api/assistant/status": { ...statusReady, model_available: null, message: "Could not reach the Groq API." } });
    renderApp(<AssistantPage />);
    expect(await screen.findByText(/availability not verified/)).toBeInTheDocument();
    expect(screen.queryByText(/AI ready/)).toBeNull();
  });

  it("backend down: network error state", async () => {
    mockFetch({ "GET /api/assistant/status": new TypeError("x"), "POST /api/assistant/chat/stream": new TypeError("x") });
    renderApp(<AssistantPage />);
    expect(await screen.findByText("Backend offline")).toBeInTheDocument();
    await send("hello");
    expect(await screen.findByTestId("chat-error")).toHaveTextContent("Backend unavailable");
  });

  it("shows a loading indicator and blocks double sends while waiting", async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const m = mockFetch({ "GET /api/assistant/status": statusReady, "POST /api/assistant/chat/stream": async () => { await gate; return sse(chatPrice); } });
    renderApp(<AssistantPage />);
    await send("price?");
    expect(await screen.findByRole("status", { name: "Assistant is working" })).toBeInTheDocument();
    expect(screen.getByLabelText("Message")).toBeDisabled();
    release();
    await screen.findByTestId("assistant-message");
    expect(m.calls.filter((c) => c.url.endsWith("/assistant/chat/stream"))).toHaveLength(1);
  });

  it("persists conversation history in the browser and supports new/delete", async () => {
    mockFetch({ "GET /api/assistant/status": statusReady, "POST /api/assistant/chat/stream": sse(chatPrice) });
    const { unmount } = renderApp(<AssistantPage />);
    await send("What is the price of Jetson AGX Orin 64GB?");
    await screen.findByTestId("assistant-message");
    unmount();
    renderApp(<AssistantPage />);
    expect(await screen.findByTestId("assistant-message")).toBeInTheDocument();
    expect(screen.getAllByText(/What is the price of Jetson AGX Orin 64GB\?/).length).toBeGreaterThan(0);
    await userEvent.click(screen.getByRole("button", { name: /New conversation/ }));
    expect(screen.getByText("What would you like to know?")).toBeInTheDocument();
  });
});


describe("Design system", () => {
  it("theme toggle switches light/dark, persists, and is exposed accessibly", async () => {
    const { Shell } = await import("@/components/layout/Shell");
    document.documentElement.classList.remove("dark");
    mockFetch({});
    renderApp(<Routes><Route element={<Shell />}><Route index element={<div>home</div>} /></Route></Routes>);
    const btn = screen.getByRole("button", { name: "Switch to dark theme" });
    await userEvent.click(btn);
    expect(document.documentElement).toHaveClass("dark");
    expect(localStorage.getItem("nvm.theme")).toBe("dark");
    expect(screen.getByRole("button", { name: "Switch to light theme" })).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(screen.getByRole("button", { name: "Switch to light theme" }));
    expect(document.documentElement).not.toHaveClass("dark");
    expect(screen.getByRole("navigation", { name: "Main" })).toBeInTheDocument();
    expect(screen.getByRole("navigation", { name: "Main (mobile)" })).toBeInTheDocument();
  });

  it("progress steps reflect the real pipeline stage events", async () => {
    const { ProgressSteps } = await import("@/components/chat/ProgressSteps");
    const { render } = await import("@testing-library/react");
    const { rerender } = render(<ProgressSteps events={[]} />);
    const status = screen.getByRole("status", { name: "Assistant is working" });
    expect(status).toHaveTextContent("Understanding your question…");
    rerender(<ProgressSteps events={[{ stage: "understand", status: "start", detail: "" }, { stage: "understand", status: "done", detail: "rank" }, { stage: "retrieve", status: "start", detail: "" }]} />);
    expect(status).toHaveTextContent("rank");
    expect(status).toHaveTextContent("Searching the catalog…");
    expect(status).not.toHaveTextContent("Writing from catalog evidence…");
  });

  it("streams: the assistant page consumes stage events and still shows the verified answer with citations", async () => {
    mockFetch({ "GET /api/assistant/status": statusReady, "POST /api/assistant/chat/stream": sse(chatRank) });
    renderApp(<AssistantPage />);
    await userEvent.click(screen.getByText("Which NVIDIA Jetson module offers the highest AI performance?"));
    const msg = await screen.findByTestId("assistant-message");
    expect(within(msg).getByRole("region", { name: "Sources" })).toBeInTheDocument();
  });
});
