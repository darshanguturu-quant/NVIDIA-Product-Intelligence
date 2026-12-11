import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ApiError, api, toQuery } from "@/services/api";
import { mockFetch } from "./utils";

describe("api service", () => {
  it("builds queries: repeats arrays, skips empty values, keeps false/0", () => {
    expect(toQuery({ category: ["module", "system"], q: "", a: undefined, b: null, c: 0, d: false, e: [] }))
      .toBe("?category=module&category=system&c=0&d=false");
    expect(toQuery({})).toBe("");
  });

  it("maps backend error bodies to ApiError with code, status, details and retryAfter", async () => {
    mockFetch({ "POST /api/assistant/chat": [429, { error: { code: "LLM_RATE_LIMITED", message: "Groq rate limit reached (free tier).", details: { retry_after_seconds: 7 } } }] });
    const e = await api.chat("hi", []).catch((x) => x as ApiError);
    expect(e).toBeInstanceOf(ApiError);
    expect(e).toMatchObject({ status: 429, code: "LLM_RATE_LIMITED", isLlmError: true, retryAfter: 7 });
  });

  it("treats unreachable backend and proxy 5xx pages as NETWORK_ERROR", async () => {
    mockFetch({ "GET /api/health": new TypeError("Failed to fetch") });
    expect(await api.health().catch((x) => x)).toMatchObject({ code: "NETWORK_ERROR", isNetwork: true });
    mockFetch({ "GET /api/health": [502, "<html>Bad gateway</html>"] });
    expect(await api.health().catch((x) => x)).toMatchObject({ code: "NETWORK_ERROR" });
  });

  it("sends the documented request shapes", async () => {
    const m = mockFetch({ "POST /api/compare": { rows: [] }, "POST /api/recommend": {}, "POST /api/assistant/chat": {}, "GET /api/products": {} });
    await api.compare(["a", "b"]);
    await api.recommend({ min_gmsl_inputs: 4 });
    await api.chat("q", Array.from({ length: 12 }, (_, i) => ({ role: "user" as const, content: String(i) })));
    await api.products({ category: ["module"], min_temp_c_lt: -20, include_unverified: false });
    expect(m.calls[0].body).toEqual({ product_ids: ["a", "b"] });
    expect(m.calls[1].body).toMatchObject({ requirements: { min_gmsl_inputs: 4 }, include_partial: true });
    expect((m.calls[2].body as { history: unknown[] }).history).toHaveLength(8);
    expect(m.calls[3].url).toContain("category=module&min_temp_c_lt=-20&include_unverified=false");
    expect(m.calls[0].url).toBe("/api/compare");
  });

  it("builds datasheet links with page anchors", () => {
    expect(api.datasheetUrl("Vecow_EAC_2100", 2)).toBe("/api/datasheets/Vecow_EAC_2100#page=2");
  });

  it("never contains API keys or Groq credentials in frontend source", () => {
    const walk = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? (e.name === "fixtures" ? [] : walk(join(d, e.name))) : [join(d, e.name)]));
    for (const f of walk(join(__dirname, ".."))) {
      if (f.endsWith("services.test.ts")) continue;
      const t = readFileSync(f, "utf-8");
      expect(t, f).not.toMatch(/gsk_[A-Za-z0-9]{10,}|api\.groq\.com|VITE_GROQ|process\.env\.GROQ/);
    }
  });
});
