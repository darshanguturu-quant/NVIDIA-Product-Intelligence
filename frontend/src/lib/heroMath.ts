/** Pure helpers for the hero's scroll choreography (unit-tested; no three.js import so they stay out of the main bundle). */
export const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smoothstep = (a: number, b: number, x: number) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };

/** 0 at the top of the pinned hero, 1 when it unpins. */
export function scrollProgress(sectionTop: number, sectionHeight: number, viewportHeight: number): number {
  const range = Math.max(1, sectionHeight - viewportHeight);
  return clamp01(-sectionTop / range);
}

/** How exploded the stack is for a scroll progress (starts slightly lifted, fully open by ~85%). */
export const explodeAmount = (p: number) => smoothstep(0.28, 0.85, p);

/** Extra Y offset (scene units) each named GLB part travels at full explosion. Order = physical stack, bottom to top. */
export const EXPLODE_Y: Record<string, number> = {
  pcb: 0, passives: 0.02, connector: 0, connector_pins: 0.02, memory_a: 0.22, memory_b: 0.22, flash_a: 0.14, flash_b: 0.14,
  bga: 0.5, soc_substrate: 0.95, ihs: 1.4, die: 1.85, heatsink: 2.6,
};

/** The layer stack shown in the legend (top of stack first) and the scroll window in which each is "active". */
export const LAYERS = [
  { key: "heatsink", title: "Heat sink", note: "Carries the SoC's heat out of the module" },
  { key: "die", title: "SoC die", note: "CPU, GPU and AI accelerators on one chip" },
  { key: "ihs", title: "Heat-spreader frame", note: "Protects the die and mounts the heat sink" },
  { key: "soc_substrate", title: "Package substrate", note: "Routes the die to the solder balls" },
  { key: "bga", title: "BGA solder balls", note: "Hundreds of electrical connections" },
  { key: "pcb", title: "Module PCB", note: "LPDDR memory, flash, power passives, board connector" },
] as const;

export function activeLayerIndex(p: number): number {
  return Math.min(LAYERS.length - 1, Math.max(0, Math.floor(smoothstep(0.42, 0.98, p) * LAYERS.length)));
}

export type V3 = [number, number, number];
/** Camera path: a slow 3/4 view that rises and pulls back to read the exploded stack. */
export function cameraAt(p: number): { pos: V3; look: V3 } {
  const t = smoothstep(0, 1, p), e = explodeAmount(p);
  return {
    pos: [lerp(4.1, 3.0, t), lerp(3.0, 4.6, t), lerp(5.9, 9.0, t)],
    look: [lerp(-0.1, -0.3, t), lerp(0.2, 1.45, e), 0],
  };
}
