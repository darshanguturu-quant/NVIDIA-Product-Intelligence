import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CustomCursor, cursorStateFor } from "@/components/ui/CustomCursor";

type Env = { fine: boolean; reduce: boolean };
function setEnv({ fine, reduce }: Env) {
  const listeners: Record<string, Set<() => void>> = {};
  const mq = (q: string) => {
    const key = q.includes("reduced") ? "reduce" : "fine";
    const l = (listeners[key] ??= new Set());
    return { get matches() { return key === "fine" ? fine : reduce; }, media: q, addEventListener: (_: string, f: () => void) => l.add(f), removeEventListener: (_: string, f: () => void) => l.delete(f), addListener() {}, removeListener() {}, dispatchEvent: () => false };
  };
  window.matchMedia = ((q: string) => mq(q)) as never;
  return { change: (next: Partial<Env>) => { if (next.fine !== undefined) fine = next.fine; if (next.reduce !== undefined) reduce = next.reduce; act(() => { Object.values(listeners).forEach((s) => s.forEach((f) => f())); }); } };
}
function pointer(type: string, init: { x?: number; y?: number; pointerType?: string; target?: Element | Window } = {}) {
  const ev = new MouseEvent(type, { clientX: init.x ?? 0, clientY: init.y ?? 0, bubbles: true, relatedTarget: null });
  Object.defineProperty(ev, "pointerType", { value: init.pointerType ?? "mouse" });
  act(() => { (init.target ?? window).dispatchEvent(ev); });
}

let frames: FrameRequestCallback[] = [];
const flush = (n = 1) => { for (let i = 0; i < n; i++) { const f = frames; frames = []; act(() => f.forEach((cb) => cb(performance.now()))); } };

beforeEach(() => {
  frames = [];
  let nextId = 0; const ids = new Map<number, FrameRequestCallback>();
  vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => { frames.push(cb); ids.set(++nextId, cb); return nextId; });
  vi.stubGlobal("cancelAnimationFrame", vi.fn((id: number) => { const cb = ids.get(id); if (cb) frames = frames.filter((f) => f !== cb); }));
  document.documentElement.classList.remove("custom-cursor");
});
afterEach(() => vi.unstubAllGlobals());

describe("custom cursor", () => {
  it("renders nothing on touch / coarse-pointer devices and never hides the native cursor", () => {
    setEnv({ fine: false, reduce: false });
    render(<CustomCursor />);
    expect(screen.queryByTestId("custom-cursor")).toBeNull();
    pointer("pointermove", { x: 50, y: 50, pointerType: "touch" });
    expect(document.documentElement).not.toHaveClass("custom-cursor");
  });

  it("is disabled under prefers-reduced-motion, and reacts if the preference changes", () => {
    const env = setEnv({ fine: true, reduce: true });
    render(<CustomCursor />);
    expect(screen.queryByTestId("custom-cursor")).toBeNull();
    env.change({ reduce: false });
    expect(screen.getByTestId("custom-cursor")).toBeInTheDocument();
    env.change({ reduce: true });
    expect(screen.queryByTestId("custom-cursor")).toBeNull();
  });

  it("keeps the native cursor until the first real mouse movement, then follows the pointer without blocking input", () => {
    setEnv({ fine: true, reduce: false });
    render(<CustomCursor />);
    const root = screen.getByTestId("custom-cursor");
    expect(root).toHaveAttribute("aria-hidden", "true");
    expect(root.style.pointerEvents).toBe("none");
    expect([...root.querySelectorAll("*")].every((e) => (e as HTMLElement).style.pointerEvents === "none" || e.tagName === "I")).toBe(true);
    expect(document.documentElement).not.toHaveClass("custom-cursor");
    pointer("pointermove", { x: 300, y: 200 });
    expect(document.documentElement).toHaveClass("custom-cursor");
    expect(root.dataset.hidden).toBe("0");
    flush(3);
    const layers = root.querySelectorAll<HTMLElement>(".cursor-layer");
    const dot = layers[layers.length - 1];
    expect(dot.style.transform).toContain("translate3d(300px,200px");
    // a click on content under the cursor still lands on the content (the layer is not hit-testable)
    const onClick = vi.fn();
    const btn = document.createElement("button"); btn.onclick = onClick; document.body.append(btn);
    btn.click(); expect(onClick).toHaveBeenCalledTimes(1); btn.remove();
  });

  it("is minimal: only a dot and a ring, ring lags slightly, then settles and sleeps (no endless rAF loop)", () => {
    setEnv({ fine: true, reduce: false });
    render(<CustomCursor />);
    pointer("pointermove", { x: 0, y: 0 });
    pointer("pointermove", { x: 400, y: 0 });
    flush(1);
    const layers = screen.getByTestId("custom-cursor").querySelectorAll<HTMLElement>(".cursor-layer");
    const x = (el: HTMLElement) => Number(/translate3d\(([-\d.]+)px/.exec(el.style.transform)![1]);
    const ring = layers[layers.length - 2], dot = layers[layers.length - 1];
    expect(layers.length).toBe(2);                // just a dot and a ring: no particles / trail layers
    expect(x(dot)).toBeGreaterThan(x(ring));      // the dot leads, the ring lags slightly
    expect(x(ring)).toBeLessThan(400);
    for (let i = 0; i < 80; i++) flush(1);
    expect(Math.round(x(ring))).toBe(400);        // converges on the pointer
    expect(frames.length).toBe(0);                // loop went to sleep
    pointer("pointermove", { x: 10, y: 10 });
    expect(frames.length).toBe(1);                // ...and wakes on the next move
  });

  it("reacts to interactive elements, cards and text fields, and to press", () => {
    setEnv({ fine: true, reduce: false });
    document.body.innerHTML = `<a href="/x" id="a">link</a><button id="b">b</button><button id="off" disabled>off</button>
      <a href="/c" data-cursor="card" id="card">card</a><input id="i"/><input type="checkbox" id="chk"/><p id="p">plain</p>`;
    const $ = (id: string) => document.getElementById(id)!;
    expect(cursorStateFor($("a"))).toBe("link");
    expect(cursorStateFor($("b"))).toBe("link");
    expect(cursorStateFor($("chk"))).toBe("link");
    expect(cursorStateFor($("off"))).toBe("idle");
    expect(cursorStateFor($("card"))).toBe("card");
    expect(cursorStateFor($("i"))).toBe("text");
    expect(cursorStateFor($("p"))).toBe("idle");
    expect(cursorStateFor(null)).toBe("idle");
    render(<CustomCursor />);
    const root = screen.getByTestId("custom-cursor");
    pointer("pointermove", { x: 5, y: 5, target: $("card") });
    expect(root.dataset.state).toBe("card");
    pointer("pointermove", { x: 6, y: 6, target: $("i") });
    expect(root.dataset.state).toBe("text");
    pointer("pointermove", { x: 7, y: 7, target: $("p") });
    expect(root.dataset.state).toBe("idle");
    pointer("pointerdown"); expect(root.dataset.down).toBe("1");
    pointer("pointerup"); expect(root.dataset.down).toBe("0");
    document.body.innerHTML = "";
  });

  it("falls back to the native cursor when a touch/pen pointer is used on a hybrid device", () => {
    setEnv({ fine: true, reduce: false });
    render(<CustomCursor />);
    pointer("pointermove", { x: 1, y: 1 });
    expect(document.documentElement).toHaveClass("custom-cursor");
    pointer("pointermove", { x: 2, y: 2, pointerType: "touch" });
    expect(document.documentElement).not.toHaveClass("custom-cursor");
    expect(screen.getByTestId("custom-cursor").dataset.hidden).toBe("1");
  });

  it("starts hidden and idle (no flash at the top-left corner before the first move)", () => {
    setEnv({ fine: true, reduce: false });
    render(<CustomCursor />);
    const root = screen.getByTestId("custom-cursor");
    expect(root.dataset).toMatchObject({ hidden: "1", state: "idle", down: "0" });
  });

  it("clears the pressed state when a gesture is cancelled (drag-and-drop, context menu, pointercancel) and hides on window blur", () => {
    setEnv({ fine: true, reduce: false });
    render(<CustomCursor />);
    const root = screen.getByTestId("custom-cursor");
    pointer("pointermove", { x: 5, y: 5 });
    for (const type of ["pointercancel", "dragend", "contextmenu"]) {
      pointer("pointerdown"); expect(root.dataset.down).toBe("1");
      pointer(type); expect(root.dataset.down).toBe("0");
    }
    act(() => { window.dispatchEvent(new Event("blur")); });
    expect(root.dataset.hidden).toBe("1");
  });

  it("hides when the mouse leaves the window", () => {
    setEnv({ fine: true, reduce: false });
    render(<CustomCursor />);
    pointer("pointermove", { x: 1, y: 1 });
    act(() => { document.dispatchEvent(new MouseEvent("mouseout", { bubbles: true, relatedTarget: null })); });
    expect(screen.getByTestId("custom-cursor").dataset.hidden).toBe("1");
    act(() => { document.dispatchEvent(new MouseEvent("mouseover", { bubbles: true })); });
    expect(screen.getByTestId("custom-cursor").dataset.hidden).toBe("0");
  });

  it("cleans up listeners, animation frames and the html class on unmount", () => {
    setEnv({ fine: true, reduce: false });
    const add = vi.spyOn(window, "addEventListener"), remove = vi.spyOn(window, "removeEventListener");
    const { unmount } = render(<CustomCursor />);
    pointer("pointermove", { x: 9, y: 9 });
    expect(document.documentElement).toHaveClass("custom-cursor");
    const added = add.mock.calls.filter(([t]) => ["pointermove", "pointerdown", "pointerup"].includes(String(t))).length;
    unmount();
    expect(document.documentElement).not.toHaveClass("custom-cursor");
    expect(remove.mock.calls.filter(([t]) => ["pointermove", "pointerdown", "pointerup"].includes(String(t))).length).toBe(added);
    expect(frames.length).toBe(0);            // the pending animation frame was really cancelled (not just cancelAnimationFrame(0))
    add.mockRestore(); remove.mockRestore();
  });
});
