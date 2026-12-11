import { useEffect, useState } from "react";

export type HeroMode = "3d" | "static";
export interface HeroModeInfo { mode: HeroMode; reason: "ok" | "small-screen" | "reduced-motion" | "no-webgl" | "touch" }

/** three.js r169 needs WebGL2. Software renderers (major performance caveat) are rejected: they run the scene at ~1-2 fps. */
export function hasWebGL(): boolean {
  try {
    const c = document.createElement("canvas");
    const gl = c.getContext("webgl2", { failIfMajorPerformanceCaveat: true }) as WebGL2RenderingContext | null;
    if (!gl) return false;
    gl.getExtension?.("WEBGL_lose_context")?.loseContext?.();   // do not leak a context just for feature detection
    return true;
  } catch { return false; }
}

/**
 * Decides whether the cinematic 3D hero may run. Static poster (no three.js download) when:
 * the viewport is small (<768 px), the user prefers reduced motion, the primary pointer is coarse (phones/tablets),
 * or WebGL is unavailable. Re-evaluates live when those conditions change.
 */
export function useHeroMode(): HeroModeInfo {
  const compute = (): HeroModeInfo => {
    if (typeof window === "undefined" || !window.matchMedia) return { mode: "static", reason: "no-webgl" };
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return { mode: "static", reason: "reduced-motion" };
    if (!window.matchMedia("(min-width: 768px)").matches) return { mode: "static", reason: "small-screen" };
    if (window.matchMedia("(pointer: coarse)").matches) return { mode: "static", reason: "touch" };
    if (!hasWebGL()) return { mode: "static", reason: "no-webgl" };
    return { mode: "3d", reason: "ok" };
  };
  const [info, setInfo] = useState<HeroModeInfo>(compute);
  useEffect(() => {
    if (!window.matchMedia) return;
    const qs = ["(prefers-reduced-motion: reduce)", "(min-width: 768px)", "(pointer: coarse)"].map((q) => window.matchMedia(q));
    const update = () => setInfo(compute());
    qs.forEach((q) => q.addEventListener?.("change", update));
    return () => qs.forEach((q) => q.removeEventListener?.("change", update));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return info;
}
