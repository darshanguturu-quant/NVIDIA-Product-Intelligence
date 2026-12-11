import { act, render, screen, waitFor } from "@testing-library/react";
import { useEffect } from "react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildTraces } from "@/components/hero/CircuitBackground";
import { EXPLODE_Y, LAYERS, activeLayerIndex, cameraAt, explodeAmount, scrollProgress, smoothstep } from "@/lib/heroMath";
import { mockFetch } from "./utils";

// The real scene needs WebGL; the page logic is what is under test, so stand in for the lazy 3D chunk.
let sceneMode: "ok" | "throw" | "lost" = "ok";
vi.mock("@/components/hero/ChipScene", () => ({
  default: ({ active, onLost }: { active: boolean; onLost?: () => void }) => {
    if (sceneMode === "throw") throw new Error("WebGL context lost");
    useEffect(() => { if (sceneMode === "lost") onLost?.(); }, [onLost]);       // a lost GPU context throws nothing; the scene reports it
    return <div data-testid="fake-scene" data-active={String(active)} />;
  },
}));

describe("hero math", () => {
  it("maps scroll position to progress 0..1 and clamps", () => {
    expect(scrollProgress(0, 2250, 900)).toBe(0);
    expect(scrollProgress(-675, 2250, 900)).toBeCloseTo(0.5);
    expect(scrollProgress(-5000, 2250, 900)).toBe(1);
    expect(scrollProgress(300, 2250, 900)).toBe(0);
  });
  it("explode amount is monotonic, starts closed and ends fully open", () => {
    const xs = Array.from({ length: 21 }, (_, i) => explodeAmount(i / 20));
    expect(xs[0]).toBe(0); expect(xs[20]).toBe(1);
    xs.slice(1).forEach((v, i) => expect(v).toBeGreaterThanOrEqual(xs[i]));
    expect(smoothstep(0, 1, 0.5)).toBe(0.5);
  });
  it("exploded layers keep the physical stack order (nothing passes through anything)", () => {
    const order = ["pcb", "bga", "soc_substrate", "ihs", "die", "heatsink"].map((k) => EXPLODE_Y[k]);
    order.slice(1).forEach((v, i) => expect(v).toBeGreaterThan(order[i]));
    expect(LAYERS.map((l) => l.key)).toEqual(["heatsink", "die", "ihs", "soc_substrate", "bga", "pcb"]);
  });
  it("camera path is continuous (no jumps) and keeps the module centred", () => {
    let prev = cameraAt(0);
    for (let i = 1; i <= 100; i++) {
      const c = cameraAt(i / 100);
      prev.pos.forEach((v, k) => expect(Math.abs(c.pos[k] - v)).toBeLessThan(0.35));
      prev.look.forEach((v, k) => expect(Math.abs(c.look[k] - v)).toBeLessThan(0.1));
      prev = c;
    }
    expect(cameraAt(1).pos[2]).toBeGreaterThan(cameraAt(0).pos[2]);   // pulls back to read the exploded stack
  });
  it("legend index stays in range and advances with scroll", () => {
    expect(activeLayerIndex(0)).toBe(0); expect(activeLayerIndex(1)).toBe(LAYERS.length - 1);
    const idx = Array.from({ length: 11 }, (_, i) => activeLayerIndex(i / 10));
    idx.slice(1).forEach((v, i) => expect(v).toBeGreaterThanOrEqual(idx[i]));
  });
  it("circuit layout is deterministic", () => {
    expect(buildTraces()).toEqual(buildTraces());
    expect(buildTraces(34, 7).length).toBe(34);
    expect(buildTraces(34, 7)[0].d).not.toBe(buildTraces(34, 8)[0].d);
  });
});

function env({ width = 1440, reduce = false, coarse = false, webgl = true }) {
  window.matchMedia = ((q: string) => ({
    matches: q.includes("reduced-motion") ? reduce : q.includes("min-width: 768px") ? width >= 768 : q.includes("pointer: coarse") ? coarse : false,
    media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false,
  })) as never;
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation((() => (webgl ? {} : null)) as never);
}
async function home() {
  const { default: HomePage } = await import("@/pages/HomePage");
  const { CompareProvider } = await import("@/hooks/useCompareSelection");
  return render(<MemoryRouter><CompareProvider><HomePage /></CompareProvider></MemoryRouter>);
}
const HEALTH = { status: "ok", catalog: { path: "x", products: 20, specifications: 486, flags: 40 } };

beforeEach(() => { sceneMode = "ok"; mockFetch({ "GET /api/health": HEALTH }); });
afterEach(() => vi.restoreAllMocks());

describe("home hero modes", () => {
  it.each([
    ["phones / small screens", { width: 390 }, "small-screen"],
    ["reduced motion", { reduce: true }, "reduced-motion"],
    ["touch-first tablets", { coarse: true }, "touch"],
    ["no WebGL", { webgl: false }, "no-webgl"],
  ])("%s -> static poster, no 3D scene is even requested", async (_n, e, reason) => {
    env(e);
    await home();
    const hero = await screen.findByTestId("hero-static");
    expect(hero).toHaveAttribute("data-reason", reason);
    expect(screen.queryByTestId("hero-3d")).toBeNull();
    expect(screen.queryByTestId("fake-scene")).toBeNull();
    expect(screen.getByRole("img", { name: /edge-AI system-on-module/i })).toHaveAttribute("src", expect.stringContaining("chip-poster.webp"));
    expect(screen.getByTestId("circuit-bg").querySelector(".circuit-pulse")).toBeNull();    // static board, no animated pulses
  });

  it("headline and both calls to action stay readable and working in every mode", async () => {
    env({ width: 390 });
    await home();
    expect(await screen.findByRole("heading", { level: 1 })).toHaveTextContent(/Choose edge-AI hardware you can prove/);
    expect(screen.getByRole("link", { name: /Ask the AI assistant/ })).toHaveAttribute("href", "/assistant");
    expect(screen.getByRole("link", { name: /Browse the catalog/ })).toHaveAttribute("href", "/catalog");
    expect(await screen.findByText(/20 products · 486 specifications/)).toBeInTheDocument();     // live numbers from the backend
  });

  it("desktop -> pinned 3D hero with the lazy scene, animated circuit pulses and the module-anatomy legend", async () => {
    env({});
    await home();
    expect(await screen.findByTestId("hero-3d")).toHaveAttribute("data-mode", "3d");
    expect(await screen.findByTestId("fake-scene")).toBeInTheDocument();
    const legend = document.querySelector<HTMLElement>('aside[aria-label="Module layers"]')!;
    expect(legend).toHaveStyle({ visibility: "hidden" });          // not focusable / announced until it is actually visible
    expect(screen.getByTestId("circuit-bg").querySelectorAll(".circuit-pulse").length).toBeGreaterThan(0);
    expect(screen.getByRole("link", { name: /Ask the AI assistant/ })).toBeInTheDocument();
  });

  it("scrolling drives the --p variable and the active legend layer through one rAF-throttled listener", async () => {
    env({});
    const q: FrameRequestCallback[] = [];
    vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => q.push(cb));
    vi.stubGlobal("cancelAnimationFrame", () => {});
    const flush = () => act(() => { q.splice(0).forEach((cb) => cb(0)); });
    let top = 0;
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
      return (this.getAttribute("data-testid") === "hero-3d" ? { top, height: 2250, bottom: top + 2250 } : { top: 0, height: 0, bottom: 0 }) as DOMRect;
    });
    await home();
    const hero = await screen.findByTestId("hero-3d");
    expect(Number(hero.style.getPropertyValue("--p"))).toBe(0);
    top = -(2250 - window.innerHeight) / 2;
    act(() => { window.dispatchEvent(new Event("scroll")); window.dispatchEvent(new Event("scroll")); });
    expect(q.length).toBe(1);                                   // many scroll events -> one frame callback (throttled)
    flush();
    expect(Number(hero.style.getPropertyValue("--p"))).toBeCloseTo(0.5, 2);
    top = -5000;
    act(() => { window.dispatchEvent(new Event("scroll")); });
    flush();
    expect(Number(hero.style.getPropertyValue("--p"))).toBe(1);
    const legend = screen.getByRole("complementary", { name: "Module layers" });         // now visible, so it is in the accessibility tree
    expect(legend).toHaveTextContent("LPDDR memory, flash, power passives, board connector");
    expect(screen.getByRole("heading", { level: 1, hidden: true }).closest("div[style]")).toHaveStyle({ visibility: "hidden" });   // faded-out headline/CTAs are not focusable or clickable
    vi.unstubAllGlobals();
  });

  it("falls back to the poster if the 3D scene crashes (e.g. WebGL context lost)", async () => {
    env({}); sceneMode = "throw";
    vi.spyOn(console, "error").mockImplementation(() => {});
    await home();
    await waitFor(() => expect(screen.getByTestId("hero-static")).toHaveAttribute("data-reason", "scene-error"));
    expect(screen.getByRole("heading", { level: 1 })).toBeInTheDocument();
  });

  it("falls back to the poster when the GPU context is lost (nothing throws)", async () => {
    env({}); sceneMode = "lost";
    await home();
    await waitFor(() => expect(screen.getByTestId("hero-static")).toHaveAttribute("data-reason", "scene-error"));
    expect(screen.queryByTestId("hero-3d")).toBeNull();
  });

  it("links to the four product areas and keeps working if the backend stats are unavailable", async () => {
    env({ width: 390 });
    mockFetch({ "GET /api/health": new TypeError("down") });
    await home();
    for (const href of ["/assistant", "/catalog", "/compare", "/recommend"]) expect(screen.getAllByRole("link").some((l) => l.getAttribute("href") === href)).toBe(true);
    expect(screen.queryByText(/specifications ·/)).toBeNull();
  });
});
