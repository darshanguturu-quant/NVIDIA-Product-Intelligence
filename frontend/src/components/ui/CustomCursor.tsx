import { useEffect, useRef, useState } from "react";

/**
 * Premium custom cursor: a glowing core, an eased ring, and a short particle trail.
 *  - Only on devices with a fine, hover-capable pointer (mouse/trackpad); touch and hybrid-touch keep the native cursor.
 *  - Disabled entirely under prefers-reduced-motion.
 *  - Never intercepts input: the layer is `pointer-events: none` and the native cursor is hidden only after the
 *    first real mouse movement (so there is never a moment with no cursor at all).
 *  - One requestAnimationFrame loop that sleeps when everything has settled; positions are written straight to the DOM,
 *    so React never re-renders while the mouse moves.
 */
const TRAIL = 7;
const INTERACTIVE = 'a[href], button, [role="button"], summary, select, label, input, textarea, [contenteditable="true"], [data-cursor]';
const TEXT = 'input:not([type="checkbox"]):not([type="radio"]):not([type="range"]), textarea, [contenteditable="true"]';

export type CursorState = "idle" | "link" | "card" | "text";

/** Which cursor shape applies to the element under the pointer. Exported for tests. */
export function cursorStateFor(target: EventTarget | null): CursorState {
  const el = (target instanceof Element ? target : null)?.closest(INTERACTIVE) as HTMLElement | null;
  if (!el) return "idle";
  const explicit = el.getAttribute("data-cursor");
  if (explicit === "card" || explicit === "link" || explicit === "text") return explicit;
  if (el.matches(TEXT)) return "text";
  if (el.matches(":disabled, [aria-disabled='true']")) return "idle";
  return "link";
}

function useSupport(): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const fine = window.matchMedia("(hover: hover) and (pointer: fine)");
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setOn(fine.matches && !reduce.matches);
    update();
    fine.addEventListener?.("change", update);
    reduce.addEventListener?.("change", update);
    return () => { fine.removeEventListener?.("change", update); reduce.removeEventListener?.("change", update); };
  }, []);
  return on;
}

export function CustomCursor() {
  const supported = useSupport();
  return supported ? <CursorLayer /> : null;
}

function CursorLayer() {
  const root = useRef<HTMLDivElement>(null);
  const dot = useRef<HTMLDivElement>(null);
  const ring = useRef<HTMLDivElement>(null);
  const trail = useRef<(HTMLDivElement | null)[]>([]);

  useEffect(() => {
    const html = document.documentElement;
    const r = root.current, d = dot.current, g = ring.current;
    if (!r || !d || !g) return;
    const tr = trail.current.filter(Boolean) as HTMLDivElement[];

    const target = { x: -100, y: -100 };
    const dotP = { x: -100, y: -100 }, ringP = { x: -100, y: -100 };
    const pts = tr.map(() => ({ x: -100, y: -100 }));
    let raf = 0, awake = false, shown = false;

    const place = (el: HTMLElement, p: { x: number; y: number }) => { el.style.transform = `translate3d(${p.x}px,${p.y}px,0)`; };
    const show = (v: boolean) => { if (shown !== v) { shown = v; r.dataset.hidden = v ? "0" : "1"; } };

    const frame = () => {
      raf = 0;
      dotP.x += (target.x - dotP.x) * 0.6; dotP.y += (target.y - dotP.y) * 0.6;
      ringP.x += (target.x - ringP.x) * 0.17; ringP.y += (target.y - ringP.y) * 0.17;
      let prev = ringP, travel = Math.hypot(target.x - ringP.x, target.y - ringP.y);
      pts.forEach((p, i) => {
        p.x += (prev.x - p.x) * 0.32; p.y += (prev.y - p.y) * 0.32;
        const el = tr[i];
        place(el, p);
        // particles only show while the cursor is travelling; they fold back into the ring when it rests
        el.style.opacity = String(Math.min(1, travel / 70) * (1 - i / (TRAIL + 1)) * 0.55);
        prev = p;
      });
      place(d, dotP); place(g, ringP);
      const settled = travel < 0.15 && Math.hypot(target.x - dotP.x, target.y - dotP.y) < 0.15;
      if (!settled && !document.hidden) raf = requestAnimationFrame(frame);
      else awake = false;
    };
    const wake = () => { if (!raf) { awake = true; raf = requestAnimationFrame(frame); } };

    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") { html.classList.remove("custom-cursor"); show(false); return; } // touch/pen: native cursor
      target.x = e.clientX; target.y = e.clientY;
      if (!shown) { // first mouse movement: start exactly under the pointer, then hide the native cursor
        dotP.x = ringP.x = target.x; dotP.y = ringP.y = target.y; pts.forEach((p) => { p.x = target.x; p.y = target.y; });
        html.classList.add("custom-cursor"); show(true);
      }
      r.dataset.state = cursorStateFor(e.target);
      wake();
    };
    const onDown = (e: PointerEvent) => { if (e.pointerType === "mouse") r.dataset.down = "1"; else { html.classList.remove("custom-cursor"); show(false); } };
    const onUp = () => { r.dataset.down = "0"; };
    const onLeave = (e: MouseEvent) => { if (!e.relatedTarget) show(false); };
    const onEnter = () => { if (html.classList.contains("custom-cursor")) show(true); };
    const onVis = () => { if (!document.hidden && awake === false) wake(); };

    r.dataset.hidden = "1"; r.dataset.state = "idle"; r.dataset.down = "0";
    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("pointerdown", onDown, { passive: true });
    window.addEventListener("pointerup", onUp, { passive: true });
    document.addEventListener("mouseout", onLeave);
    document.addEventListener("mouseover", onEnter);
    document.addEventListener("visibilitychange", onVis);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("pointerup", onUp);
      document.removeEventListener("mouseout", onLeave);
      document.removeEventListener("mouseover", onEnter);
      document.removeEventListener("visibilitychange", onVis);
      html.classList.remove("custom-cursor"); // always restore the native cursor
    };
  }, []);

  return (
    <div ref={root} className="cursor-root" aria-hidden="true" data-testid="custom-cursor" style={{ pointerEvents: "none" }}>
      {Array.from({ length: TRAIL }, (_, i) => (
        <div key={i} ref={(el) => { trail.current[i] = el; }} className="cursor-layer" style={{ pointerEvents: "none" }}>
          <i className="cursor-particle" style={{ width: 5 - i * 0.45, height: 5 - i * 0.45 }} />
        </div>
      ))}
      <div ref={ring} className="cursor-layer" style={{ pointerEvents: "none" }}><i className="cursor-ring" /></div>
      <div ref={dot} className="cursor-layer" style={{ pointerEvents: "none" }}><i className="cursor-dot" /></div>
    </div>
  );
}
