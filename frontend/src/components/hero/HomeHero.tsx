import clsx from "clsx";
import { ArrowRight, ChevronDown } from "lucide-react";
import { Component, Suspense, lazy, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { CircuitBackground } from "@/components/hero/CircuitBackground";
import { ChipPoster } from "@/components/hero/ChipPoster";
import { useHeroMode } from "@/hooks/useHeroMode";
import { LAYERS, activeLayerIndex, scrollProgress } from "@/lib/heroMath";

// The 3D scene (three.js + R3F + GLB) is a separate chunk that is only requested when the hero actually runs in 3D mode.
const ChipScene = lazy(() => import("@/components/hero/ChipScene"));

class SceneBoundary extends Component<{ children: ReactNode; onError: () => void }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch() { this.props.onError(); }
  render() { return this.state.failed ? null : this.props.children; }
}

export function HomeHero({ stats }: { stats?: { products: number; specifications: number } | null }) {
  const info = useHeroMode();
  const [failed, setFailed] = useState(false);
  const [ready, setReady] = useState(false);
  const [visible, setVisible] = useState(true);
  const [layer, setLayer] = useState(0);
  const [phase, setPhase] = useState({ copy: true, legend: false });   // what is actually visible (and therefore focusable/clickable) at this scroll position
  const section = useRef<HTMLElement>(null);
  const progress = useRef(0);
  const snapshotP = import.meta.env.DEV ? Number(new URLSearchParams(location.search).get("poster")) || null : null; // dev-only: capture the poster
  const is3d = info.mode === "3d" && !failed;

  // scroll → progress (one rAF-throttled passive listener; CSS variable for the overlays, a ref for the 3D scene)
  useEffect(() => {
    if (!is3d) return;
    const el = section.current;
    if (!el) return;
    let raf = 0;
    const update = () => {
      raf = 0;
      const r = el.getBoundingClientRect();
      const p = scrollProgress(r.top, r.height, window.innerHeight);
      progress.current = p; el.style.setProperty("--p", p.toFixed(4));
      const idx = activeLayerIndex(p); setLayer((l) => (l === idx ? l : idx));
      const copy = p < 0.5, legend = p > 0.4;
      setPhase((s0) => (s0.copy === copy && s0.legend === legend ? s0 : { copy, legend }));
    };
    const onScroll = () => { if (!raf) raf = requestAnimationFrame(update); };
    update();
    window.addEventListener("scroll", onScroll, { passive: true }); window.addEventListener("resize", onScroll, { passive: true });
    return () => { cancelAnimationFrame(raf); window.removeEventListener("scroll", onScroll); window.removeEventListener("resize", onScroll); setReady(false); setVisible(true); progress.current = 0; };   // leaving 3D mode: the poster must cover the next scene
  }, [is3d]);

  // render only while on screen and the tab is visible
  useEffect(() => {
    const el = section.current;
    if (!is3d || !el || !("IntersectionObserver" in window)) return;
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), { threshold: 0 });
    io.observe(el);
    const onVis = () => setVisible(!document.hidden && (el.getBoundingClientRect().bottom > 0));
    document.addEventListener("visibilitychange", onVis);
    return () => { io.disconnect(); document.removeEventListener("visibilitychange", onVis); };
  }, [is3d]);

  const onReady = useCallback(() => setReady(true), []);
  const onError = useCallback(() => setFailed(true), []);   // render crash or lost GPU context -> static poster

  const copy = (
    <div className="relative z-10 max-w-xl" style={is3d ? { opacity: "clamp(0, calc(1.6 - var(--p, 0) * 3.2), 1)", transform: "translate3d(calc(var(--p, 0) * -48px), 0, 0)", visibility: phase.copy ? "visible" : "hidden" } as React.CSSProperties : undefined}>
      <p className="eyebrow mb-4 animate-fade-up">Industrial edge AI · Jetson &amp; IGX</p>
      <h1 className="animate-fade-up text-[2.6rem] font-semibold leading-[1.04] tracking-tight [animation-delay:60ms] sm:text-6xl">
        Choose edge-AI hardware <span className="text-gradient">you can prove.</span>
      </h1>
      <p className="animate-fade-up mt-5 max-w-lg text-base leading-relaxed text-muted [animation-delay:120ms] sm:text-lg">
        Ask in plain language, compare modules and industrial systems, and trace every specification to its datasheet page.
      </p>
      <div className="animate-fade-up mt-8 flex flex-wrap items-center gap-3 [animation-delay:180ms]">
        <Link to="/assistant" className="group inline-flex items-center gap-2 rounded-xl bg-accent px-5 py-3 text-sm font-semibold text-accent-on shadow-glow transition hover:brightness-110 active:scale-[.98]">
          Ask the AI assistant <ArrowRight className="h-4 w-4 transition group-hover:translate-x-0.5" />
        </Link>
        <Link to="/catalog" className="inline-flex items-center gap-2 rounded-xl border border-line bg-surface/80 px-5 py-3 text-sm font-semibold backdrop-blur transition hover:border-line-strong hover:bg-sunken">Browse the catalog</Link>
      </div>
      {stats && <p className="num animate-fade-in mt-8 text-xs text-subtle">{stats.products} products · {stats.specifications} specifications · every value cited to its datasheet page</p>}
    </div>
  );

  const scrim = (
    <>
      <div aria-hidden className="pointer-events-none absolute inset-y-0 left-0 z-[5] hidden w-[62%] bg-gradient-to-r from-bg via-bg/80 to-transparent lg:block" />
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 z-[5] h-[62%] bg-gradient-to-b from-bg via-bg/80 to-transparent lg:hidden" />
    </>
  );

  if (!is3d) {
    return (
      <section data-testid="hero-static" data-mode="static" data-reason={failed ? "scene-error" : info.reason} className="relative isolate overflow-hidden border-b border-line">
        <div aria-hidden className="aurora absolute inset-x-0 top-0 h-72" />
        <CircuitBackground animated={false} className="opacity-70 [mask-image:radial-gradient(ellipse_80%_80%_at_50%_30%,#000,transparent)]" />
        <div className="relative mx-auto grid max-w-7xl items-center gap-6 px-4 pb-12 pt-12 sm:px-6 md:grid-cols-[1.05fr_1fr] md:pt-20">
          {copy}
          <div className="relative flex justify-center"><ChipPoster className="w-full max-w-md md:max-w-none" float={info.reason !== "reduced-motion"} /></div>
        </div>
      </section>
    );
  }

  return (
    <section ref={section} data-testid="hero-3d" data-mode="3d" className="relative h-[250vh]" style={{ "--p": 0 } as React.CSSProperties}>
      <div className="sticky top-[65px] h-[calc(100svh-65px)] overflow-hidden border-b border-line">
        <div aria-hidden className="aurora absolute inset-x-0 top-0 h-80" />
        <CircuitBackground className="opacity-90 [mask-image:radial-gradient(ellipse_90%_90%_at_60%_45%,#000_20%,transparent_85%)]" />
        {scrim}
        {/* 3D stage: poster first (no layout shift), cross-fades to the live scene once the first frame is ready */}
        <div className="absolute inset-x-0 bottom-0 z-[1] h-[52%] lg:inset-y-0 lg:left-auto lg:right-0 lg:h-auto lg:w-[68%]">
          <div aria-hidden={ready} className={clsx("absolute inset-0 flex items-center justify-center transition-opacity duration-700", ready ? "opacity-0" : "opacity-100")}><ChipPoster className="w-full max-w-2xl" float={false} /></div>
          <div aria-hidden className={clsx("absolute inset-0 transition-opacity duration-700", ready ? "opacity-100" : "opacity-0")} data-testid="hero-canvas">
            <SceneBoundary onError={onError}>
              <Suspense fallback={null}>
                <ChipScene progress={progress} active={visible || !!snapshotP} onReady={onReady} onLost={onError} snapshot={snapshotP ? { p: snapshotP } : undefined} />
              </Suspense>
            </SceneBoundary>
          </div>
        </div>
        <div className="relative z-10 mx-auto flex h-full max-w-7xl items-start px-4 pt-10 sm:px-6 lg:items-center lg:pt-0">{copy}</div>

        {/* module anatomy: appears as the stack opens */}
        <aside aria-label="Module layers" className="pointer-events-none absolute left-8 top-1/2 z-10 hidden w-64 -translate-y-1/2 lg:block" style={{ opacity: "clamp(0, calc((var(--p, 0) - 0.4) * 5), 1)", visibility: phase.legend ? "visible" : "hidden" } as React.CSSProperties}>
          <p className="label">Module anatomy</p>
          <ol className="space-y-1.5">
            {LAYERS.map((l, i) => (
              <li key={l.key} className={clsx("rounded-xl border px-3 py-2 backdrop-blur transition-all duration-300", i === layer ? "border-accent/60 bg-surface/80 shadow-glow" : "border-transparent bg-surface/30 opacity-60")}>
                <p className="text-xs font-semibold">{l.title}</p>
                {i === layer && <p className="mt-0.5 text-2xs text-muted">{l.note}</p>}
              </li>
            ))}
          </ol>
        </aside>

        <div className="pointer-events-none absolute inset-x-0 bottom-5 z-10 flex justify-center" style={{ opacity: "clamp(0, calc(1 - var(--p, 0) * 6), 1)" } as React.CSSProperties}>
          <span className="inline-flex items-center gap-2 rounded-full border border-line bg-surface/70 px-3 py-1.5 text-2xs font-medium text-muted backdrop-blur">Scroll to open the module <ChevronDown className="h-3.5 w-3.5 animate-pulseDot" /></span>
        </div>
        <div aria-hidden className="absolute inset-x-0 bottom-0 z-10 h-0.5 origin-left bg-accent/70" style={{ transform: "scaleX(var(--p, 0))" } as React.CSSProperties} />
      </div>
    </section>
  );
}
