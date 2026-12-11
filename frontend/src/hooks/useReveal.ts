import { useEffect, useState } from "react";

const instant = () => import.meta.env.MODE === "test" || (typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);

/** Progressive reveal of an ALREADY VERIFIED answer (word by word). Never cuts inside **bold** or a [n] marker. */
export function useReveal(text: string, enabled: boolean, msPerWord = 18): { shown: string; done: boolean } {
  const skip = !enabled || instant();
  const [n, setN] = useState(skip ? Infinity : 0);
  useEffect(() => {
    if (skip) { setN(Infinity); return; }
    const total = text.split(/(\s+)/).length;
    const step = Math.max(1, Math.ceil(total / 90)); // long answers still finish in ~1.6 s
    let i = 0;
    const t = setInterval(() => { i += step * 2; setN(i); if (i >= total) clearInterval(t); }, msPerWord * step);
    return () => clearInterval(t);
  }, [text, skip, msPerWord]);
  if (n === Infinity) return { shown: text, done: true };
  const parts = text.split(/(\s+)/);
  let shown = parts.slice(0, n).join("");
  if ((shown.match(/\*\*/g)?.length ?? 0) % 2) shown += "**";       // keep bold balanced while typing
  shown = shown.replace(/\[\d*$/, "");                                  // never show half a citation marker
  return { shown, done: n >= parts.length };
}
