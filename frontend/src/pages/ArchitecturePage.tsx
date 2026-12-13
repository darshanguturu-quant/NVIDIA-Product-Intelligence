import { Minus, Plus, RotateCcw } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button, PageHeader, Spinner } from "@/components/ui";
import { useTheme } from "@/hooks/useTheme";
import { extractDiagrams } from "@/lib/diagrams";
import architecture from "../../../docs/ARCHITECTURE.md?raw";
import nvidia from "../../../docs/NVIDIA.md?raw";

const DIAGRAMS = [...extractDiagrams(architecture), ...extractDiagrams(nvidia).map((d) => ({ ...d, title: `${d.title} — not implemented` }))];

export default function ArchitecturePage() {
  const { theme } = useTheme();
  const [index, setIndex] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [svg, setSvg] = useState("");
  const [failed, setFailed] = useState(false);
  const drag = useRef<{ x: number; y: number; left: number; top: number } | null>(null);
  const current = DIAGRAMS[index];

  useEffect(() => {
    let live = true;
    setSvg(""); setFailed(false);
    import("mermaid").then(async ({ default: mermaid }) => {
      mermaid.initialize({ startOnLoad: false, securityLevel: "strict", theme: theme === "dark" ? "dark" : "neutral" });
      const out = await mermaid.render(`arch-${index}-${theme}`, current.code);
      if (live) setSvg(out.svg);
    }).catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [index, theme, current.code]);

  return (
    <>
      <PageHeader eyebrow="Architecture" title="How the platform works" subtitle="Rendered from the project's own documentation. Drag to pan, use the buttons to zoom." />
      <div role="tablist" aria-label="Diagrams" className="mb-4 flex flex-wrap gap-2">
        {DIAGRAMS.map((d, i) => <Button key={d.title} role="tab" aria-selected={i === index} size="sm" variant={i === index ? "dark" : "secondary"} onClick={() => { setIndex(i); setZoom(1); }}>{d.title}</Button>)}
      </div>
      <section className="surface overflow-hidden" aria-label={current.title}>
        <div className="flex items-center gap-2 border-b border-line p-2">
          <Button size="sm" aria-label="Zoom out" onClick={() => setZoom((z) => Math.max(0.4, z - 0.2))}><Minus className="h-3.5 w-3.5" /></Button>
          <Button size="sm" aria-label="Zoom in" onClick={() => setZoom((z) => Math.min(3, z + 0.2))}><Plus className="h-3.5 w-3.5" /></Button>
          <Button size="sm" aria-label="Reset zoom" onClick={() => setZoom(1)}><RotateCcw className="h-3.5 w-3.5" /></Button>
          <span className="num text-xs text-subtle">{Math.round(zoom * 100)}%</span>
        </div>
        <div className="h-[28rem] cursor-grab overflow-auto p-4 active:cursor-grabbing"
          onPointerDown={(e) => { drag.current = { x: e.clientX, y: e.clientY, left: e.currentTarget.scrollLeft, top: e.currentTarget.scrollTop }; }}
          onPointerMove={(e) => { const d = drag.current; if (!d || !e.buttons) return; e.currentTarget.scrollLeft = d.left - (e.clientX - d.x); e.currentTarget.scrollTop = d.top - (e.clientY - d.y); }}>
          {failed ? <pre className="text-xs">{current.code}</pre> : !svg ? <Spinner /> : <div style={{ width: `${zoom * 100}%` }} className="[&_svg]:!max-w-full [&_svg]:h-auto [&_svg]:w-full" dangerouslySetInnerHTML={{ __html: svg }} />}
        </div>
        <details className="border-t border-line p-3"><summary className="cursor-pointer text-xs font-medium text-muted">Diagram source</summary><pre className="mt-2 overflow-x-auto text-2xs text-muted">{current.code}</pre></details>
      </section>
    </>
  );
}
