import { useMemo } from "react";

/** Deterministic PRNG so the board layout is identical on every render / in tests. */
function rng(seed: number) { let a = seed; return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

export interface Trace { d: string; end: [number, number]; len: number }
const W = 1600, H = 900;

/** Orthogonal traces with 45° jogs, like PCB routing. */
export function buildTraces(count = 34, seed = 7): Trace[] {
  const r = rng(seed), out: Trace[] = [];
  for (let i = 0; i < count; i++) {
    let x = r() < 0.5 ? -20 : W + 20, y = 40 + r() * (H - 80);
    const dir = x < 0 ? 1 : -1, pts: [number, number][] = [[x, y]];
    let len = 0;
    const steps = 3 + Math.floor(r() * 3);
    for (let s = 0; s < steps; s++) {
      const run = 90 + r() * 260;
      x += dir * run; pts.push([x, y]); len += run;
      if (s < steps - 1) { const jog = (r() < 0.5 ? -1 : 1) * (40 + r() * 110); x += dir * Math.abs(jog) * 0.6; y += jog * 0.6; y = Math.min(H - 20, Math.max(20, y)); pts.push([x, y]); len += Math.abs(jog); }
    }
    out.push({ d: "M" + pts.map((p) => `${p[0].toFixed(0)} ${p[1].toFixed(0)}`).join(" L"), end: pts[pts.length - 1], len });
  }
  return out;
}

/** Subtle, low-contrast circuit-board pattern with a few slow signal pulses. Static when `animated` is false. */
export function CircuitBackground({ animated = true, className = "" }: { animated?: boolean; className?: string }) {
  const traces = useMemo(() => buildTraces(), []);
  const pulses = useMemo(() => traces.filter((_, i) => i % 5 === 1).slice(0, 7), [traces]);
  return (
    <svg aria-hidden="true" data-testid="circuit-bg" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid slice" className={`pointer-events-none absolute inset-0 h-full w-full ${className}`}>
      <g fill="none" stroke="rgb(var(--accent) / .13)" strokeWidth="1.2" strokeLinejoin="round">
        {traces.map((t, i) => <path key={i} d={t.d} />)}
      </g>
      <g fill="rgb(var(--bg))" stroke="rgb(var(--accent) / .3)" strokeWidth="1.2">
        {traces.map((t, i) => <circle key={i} cx={t.end[0]} cy={t.end[1]} r="3.2" />)}
      </g>
      {animated && (
        <g fill="none" stroke="rgb(var(--accent) / .75)" strokeWidth="1.6" strokeLinecap="round">
          {pulses.map((t, i) => (
            <path key={i} d={t.d} className="circuit-pulse" pathLength={1000} style={{ animationDuration: `${9 + (i % 4) * 2.5}s`, animationDelay: `${-i * 2.1}s` }} />
          ))}
        </g>
      )}
    </svg>
  );
}
