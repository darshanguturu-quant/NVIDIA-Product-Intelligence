import { Download, Pause, Play } from "lucide-react";
import { Suspense, lazy, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Badge, Button, ErrorBanner, PageHeader, Spinner } from "@/components/ui";
import { useHeroMode } from "@/hooks/useHeroMode";
import { BELT, DEFAULT_CELL, cameraPositions, partPositions, partsPicked, requirementsFor, sensorTripped, toUsda, type CameraLink, type CellConfig } from "@/lib/twin";
import { api, asApiError, type ApiError } from "@/services/api";
import type { RecommendResponse } from "@/types/api";

const TwinScene = lazy(() => import("@/components/twin/TwinScene"));

function download(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = Object.assign(document.createElement("a"), { href: url, download: name });
  a.click();
  URL.revokeObjectURL(url);
}

/** Top-down fallback when 3D is unavailable (small screen, reduced motion, no WebGL). */
function TopView({ config, t }: { config: CellConfig; t: number }) {
  return (
    <svg viewBox="-5 -3 10 6" className="h-full w-full" role="img" aria-label="Top-down view of the production cell">
      <rect x={-BELT.length / 2} y={-0.45} width={BELT.length} height={0.9} className="fill-line" />
      {partPositions(t, config.speed).map((x, i) => <rect key={i} x={x - 0.18} y={-0.18} width={0.36} height={0.36} fill="#c9a36a" />)}
      <circle cx={BELT.pickX} cy={-1.3} r={0.35} className="fill-muted" />
      <circle cx={BELT.pickX} cy={0.65} r={0.12} className={sensorTripped(t, config.speed) ? "fill-accent" : "fill-subtle"} />
      {cameraPositions(config.cameras).map((p, i) => <circle key={i} cx={p[0]} cy={p[2]} r={0.16} className="fill-accent" />)}
      <rect x={-4} y={-2.4} width={0.8} height={0.6} className="fill-fg" />
    </svg>
  );
}

export default function TwinPage() {
  const view = useHeroMode();
  const [config, setConfig] = useState<CellConfig>(DEFAULT_CELL);
  const [running, setRunning] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const clock = useRef(0);
  const [result, setResult] = useState<RecommendResponse | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [busy, setBusy] = useState(false);
  const is3d = view.mode === "3d";

  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => { if (!is3d) clock.current += 0.1; setSeconds(clock.current); }, 100);   // the 3D scene advances its own clock
    return () => clearInterval(timer);
  }, [running, is3d]);

  const set = <K extends keyof CellConfig>(k: K, v: CellConfig[K]) => { setConfig((c) => ({ ...c, [k]: v })); setResult(null); };
  const check = async () => {
    setBusy(true); setError(null);
    try { setResult(await api.recommend(requirementsFor(config), { limit: 5 })); }
    catch (e) { setError(asApiError(e)); }
    finally { setBusy(false); }
  };
  const brief = () => download("deployment-brief.json", JSON.stringify({
    generated_at: new Date().toISOString(), cell: config, requirements: requirementsFor(config),
    candidates: result?.recommendations.map((r) => ({ product: r.product.name, fit: r.fit, datasheet: r.product.datasheet, unverified: r.unverified.map((c) => c.label), not_met: r.not_met.map((c) => c.label) })) ?? null,
    note: "Illustrative browser simulation. Confirm interfaces, thermal design and software support with the vendor.",
  }, null, 2), "application/json");
  const full = result?.recommendations.filter((r) => r.fit === "FULL_MATCH") ?? [];

  return (
    <>
      <PageHeader eyebrow="Physical AI" title="Digital twin: inspection cell" subtitle="Design a robotic cell, run it in the browser, then check which catalog systems meet what it needs." />
      <p role="note" className="mb-5 rounded-xl border border-line bg-sunken px-4 py-2.5 text-xs text-muted">
        This is an illustrative browser simulation (scripted motion, no physics engine). It does not use NVIDIA Omniverse or Isaac Sim.
      </p>
      <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
        <section aria-label="Simulation" className="surface overflow-hidden">
          <div className="h-[22rem] bg-sunken md:h-[28rem]">
            {is3d ? <Suspense fallback={<div className="grid h-full place-items-center"><Spinner /></div>}><TwinScene config={config} clock={clock} running={running} /></Suspense>
              : <TopView config={config} t={seconds} />}
          </div>
          <div className="flex flex-wrap items-center gap-3 border-t border-line p-4">
            <Button variant="primary" onClick={() => setRunning((r) => !r)}>{running ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}{running ? "Pause" : "Run simulation"}</Button>
            <span className="num text-xs text-muted">Simulated {seconds.toFixed(0)} s · parts picked {partsPicked(seconds, config.speed)}</span>
            {sensorTripped(seconds, config.speed) && running && <Badge tone="green">Sensor: part at station</Badge>}
          </div>
        </section>
        <section aria-label="Cell design" className="surface space-y-4 p-4">
          <label className="block"><span className="label">Cameras: {config.cameras}</span>
            <input type="range" min={1} max={8} value={config.cameras} onChange={(e) => set("cameras", Number(e.target.value))} className="w-full" /></label>
          <label className="block"><span className="label">Camera connection</span>
            <select className="input" value={config.link} onChange={(e) => set("link", e.target.value as CameraLink)}>
              <option value="gmsl">GMSL</option><option value="mipi">MIPI</option><option value="poe">PoE (network cameras)</option>
            </select></label>
          <label className="block"><span className="label">Coldest ambient (°C)</span>
            <select className="input" value={config.minAmbientC ?? ""} onChange={(e) => set("minAmbientC", e.target.value === "" ? null : Number(e.target.value))}>
              <option value="">Not required</option><option value="0">0</option><option value="-10">-10</option><option value="-20">-20</option><option value="-40">-40</option>
            </select></label>
          <label className="block"><span className="label">Minimum memory (GB)</span>
            <select className="input" value={config.minMemoryGb ?? ""} onChange={(e) => set("minMemoryGb", e.target.value === "" ? null : Number(e.target.value))}>
              <option value="">Not required</option><option value="8">8</option><option value="16">16</option><option value="32">32</option><option value="64">64</option>
            </select></label>
          <label className="block"><span className="label">Conveyor speed: {config.speed.toFixed(1)} m/s</span>
            <input type="range" min={0.2} max={1.5} step={0.1} value={config.speed} onChange={(e) => set("speed", Number(e.target.value))} className="w-full" /></label>
          <Button variant="dark" className="w-full" onClick={check} disabled={busy}>{busy && <Spinner className="h-4 w-4 text-on-inverse" />}Check catalog hardware</Button>
          <div className="flex gap-2">
            <Button size="sm" onClick={brief} disabled={!result}><Download className="h-3.5 w-3.5" />Deployment brief</Button>
            <Button size="sm" onClick={() => download("cell.usda", toUsda(config), "text/plain")}><Download className="h-3.5 w-3.5" />OpenUSD</Button>
          </div>
        </section>
      </div>

      {error && <div className="mt-6"><ErrorBanner error={error} onRetry={check} /></div>}
      {result && (
        <section aria-label="Hardware check" className="surface mt-6 p-5">
          <h2 className="mb-1 text-lg">Hardware check</h2>
          <p className="mb-3 text-sm text-muted">{full.length ? `${full.length} system(s) confirmed by the catalog.` : "No system is confirmed for every requirement; see what is missing or unverifiable."}</p>
          <ul className="divide-y divide-line">
            {result.recommendations.map((r) => (
              <li key={r.product.product_id} className="flex flex-wrap items-center gap-2 py-2.5 text-sm">
                <Link to={`/catalog/${r.product.product_id}`} className="font-semibold hover:text-accent-strong">{r.product.name}</Link>
                <Badge tone={r.fit === "FULL_MATCH" ? "green" : r.fit === "PARTIAL_MATCH" ? "red" : "amber"}>{r.fit === "FULL_MATCH" ? "Confirmed" : r.fit === "PARTIAL_MATCH" ? "Misses a requirement" : "Needs verification"}</Badge>
                <span className="text-xs text-subtle">{[...r.not_met.map((c) => `not met: ${c.label}`), ...r.unverified.map((c) => `unverified: ${c.label}`)].join(" · ")}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
