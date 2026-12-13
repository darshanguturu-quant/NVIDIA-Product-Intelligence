import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import RecommendPage from "@/pages/RecommendPage";
import meta from "./fixtures/real/meta.json";
import { mockFetch, renderApp } from "./utils";

const base = {
  intent: "recommend", route: "requirements", products: [], sources: [], limitations: [], trace: [], model: null,
  grounding: { status: "deterministic", checks: [], attempts: 0 }, clarification: null, understanding: { reference_products: ["Jetson Orin NX 16GB"] },
};

describe("requirement queries on the Recommend page", () => {
  it("does not claim that no requirements were found, or re-run a search that would drop the reference module", async () => {
    const m = mockFetch({ "GET /api/meta/filters": meta, "POST /api/assistant/chat": { ...base, answer: "Checked 5 product(s): 0 CONFIRMED." } });
    renderApp(<RecommendPage />);
    await userEvent.type(screen.getByPlaceholderText(/rugged fanless/), "based on Orin NX 16GB with 4 GMSL inputs");
    await userEvent.click(screen.getByRole("button", { name: "Find products" }));
    expect(await screen.findByText(/0 CONFIRMED/)).toBeInTheDocument();
    expect(screen.queryByText(/no requirements could be extracted/)).toBeNull();
    expect(m.calls.some((c) => c.url.includes("/api/recommend"))).toBe(false);
  });
});
