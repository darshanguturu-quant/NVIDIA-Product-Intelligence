import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import architecture from "../../../docs/ARCHITECTURE.md?raw";
import { AssistantMessage } from "@/components/chat/AssistantMessage";
import { AuthProvider } from "@/hooks/useAuth";
import { extractDiagrams } from "@/lib/diagrams";
import { scoped, setStorageScope } from "@/lib/storageScope";
import AdminPage from "@/pages/admin/AdminPage";
import AssistantPage from "@/pages/AssistantPage";
import CompatibilityPage from "@/pages/CompatibilityPage";
import DiscoverPage from "@/pages/DiscoverPage";
import type { ChatResponse } from "@/types/api";
import chatPrice from "./fixtures/mock-llm/chat_price.json";
import productsAll from "./fixtures/real/products_all.json";
import { mockFetch, renderApp } from "./utils";

const ADMIN = {
  authenticated: true, email: "a@acme.test", role: "admin", org_id: "acme", org_name: "Acme", auth_mode: "open",
  assistant: { name: "", greeting: "", scope_note: "", out_of_scope_reply: "" },
};
const ANALYTICS = {
  days: 30, catalog: { products: 0, datasheets: 0, specifications: 0, completeness: null, completeness_note: "", completeness_fields: [] },
  activity: { chat: 0, search: 0, compare: 0, recommend: 0, product_view: 0 }, daily: [], top_products: [], common_questions: [],
  unanswered: [], blocked: 0, latency_ms: { count: 0, p50: null, p95: null }, models: [], errors: {}, questions_stored: true,
};

afterEach(() => setStorageScope(null));

describe("platform pages", () => {
  it("discovery shows the ranking mode and never calls a match a recommendation", async () => {
    const product = productsAll.items[0];
    mockFetch({ "POST /api/search/hybrid": { query: "x", mode: "keyword", excluded_by_requirements: 2,
      hits: [{ product, score: 1, matched_by: ["keyword"], matches: [], passages: [], unverified: ["Memory >= 8 GB"] }] } });
    renderApp(<DiscoverPage />);
    await userEvent.type(screen.getByLabelText("What do you need?"), "rugged");
    await userEvent.click(screen.getByRole("button", { name: "Search" }));
    const results = await screen.findByRole("region", { name: "Search results" });
    expect(results).toHaveTextContent("keyword ranking · 2 excluded by your filters. A search match is not a confirmed recommendation.");
    expect(results).toHaveTextContent("Unverified: Memory >= 8 GB");
  });

  it("compatibility shows the backend verdict and its caveat", async () => {
    mockFetch({ "GET /api/products": productsAll,
      "GET /api/compatibility/modules": { verdict: "SAME_FAMILY_UNCONFIRMED", summary: "Same family only.", evidence: [] } });
    renderApp(<CompatibilityPage />);
    const region = await screen.findByRole("region", { name: "Module and system" });
    const mod = productsAll.items.find((p) => p.category === "module")!, sys = productsAll.items.find((p) => p.category === "system")!;
    await within(region).findByRole("option", { name: mod.name });
    await userEvent.selectOptions(within(region).getByLabelText("Compute module"), mod.product_id);
    await userEvent.selectOptions(within(region).getByLabelText("System or kit"), sys.product_id);
    await userEvent.click(within(region).getByRole("button", { name: "Check pair" }));
    expect(await within(region).findByRole("status")).toHaveTextContent("Same family, not confirmed");
    expect(within(region).getByRole("status")).toHaveTextContent("Does not verify carrier pinout");
  });

  it("admin page asks anonymous visitors to sign in", async () => {
    mockFetch({ "GET /api/auth/me": { ...ADMIN, authenticated: false, role: "customer" } });
    renderApp(<AuthProvider><AdminPage /></AuthProvider>);
    expect(await screen.findByText("Administrator sign-in needed")).toBeInTheDocument();
  });

  it("an admin with no activity sees empty states, not sample numbers", async () => {
    mockFetch({ "GET /api/auth/me": ADMIN, "GET /api/admin/analytics": ANALYTICS });
    renderApp(<AuthProvider><AdminPage /></AuthProvider>);
    expect(await screen.findByText("No product activity yet.")).toBeInTheDocument();
    expect(screen.getByText("No model calls recorded.")).toBeInTheDocument();
    expect(scoped("nvm.compare")).toBe("nvm.compare:acme:a@acme.test");
  });

  it("sign-in-only deployments show the login form first", async () => {
    mockFetch({ "GET /api/auth/me": [401, { error: { code: "AUTH_REQUIRED", message: "Sign in to continue." } }] });
    renderApp(<AuthProvider><p>private app</p></AuthProvider>);
    expect(await screen.findByRole("button", { name: "Sign in" })).toBeInTheDocument();
    expect(screen.queryByText("private app")).toBeNull();
  });

  it("chat shows confidence with reasons and sends a suggested follow-up", async () => {
    const sent: string[] = [];
    const r = { ...(chatPrice as unknown as ChatResponse), confidence: { level: "low" as const, reasons: ["No datasheet citation supports this answer."] }, follow_ups: ["What is its power envelope?"] };
    renderApp(<AssistantMessage id="x" r={r} onSend={(t) => sent.push(t)} />);
    expect(screen.getByText("Low confidence")).toHaveAttribute("title", "No datasheet citation supports this answer.");
    await userEvent.click(screen.getByRole("button", { name: "What is its power envelope?" }));
    expect(sent).toEqual(["What is its power envelope?"]);
  });

  it("the architecture explorer's diagrams come from the documentation", () => {
    const d = extractDiagrams(architecture);
    expect(d.map((x) => x.title)).toContain("2. End-to-end request flow");
    expect(d.length).toBeGreaterThanOrEqual(5);
    expect(d.every((x) => /^(flowchart|sequenceDiagram|stateDiagram)/.test(x.code))).toBe(true);
  });
});

describe("multi-company branding", () => {
  it("shows the organization's own assistant name and no NVIDIA suggestions", async () => {
    mockFetch({ "GET /api/auth/me": { ...ADMIN, is_default_org: false, assistant: { ...ADMIN.assistant, name: "Acme Helper", greeting: "Hello from Acme" } },
      "GET /api/assistant/status": { configured: false, model: "m", model_available: null, available_models: [], message: "off" } });
    renderApp(<AuthProvider><AssistantPage /></AuthProvider>);
    expect(await screen.findByText("Acme Helper")).toBeInTheDocument();
    expect(screen.getByText("Hello from Acme")).toBeInTheDocument();
    expect(screen.queryByText(/Jetson/)).toBeNull();
  });
});
