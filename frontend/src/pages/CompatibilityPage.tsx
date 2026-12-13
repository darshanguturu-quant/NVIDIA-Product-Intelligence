import { useState } from "react";
import { SourceChip } from "@/components/product/parts";
import { Badge, Button, ErrorBanner, PageHeader, Skeleton } from "@/components/ui";
import { useAsync } from "@/hooks/useAsync";
import { api, asApiError, type ApiError } from "@/services/api";
import type { CompatibilityResponse, ModulePairResponse, ProductSummary, Requirements } from "@/types/api";

const VERDICT: Record<ModulePairResponse["verdict"], { label: string; tone: "green" | "amber" | "neutral" }> = {
  LISTED: { label: "Listed in the datasheet", tone: "green" }, SAME_FAMILY_UNCONFIRMED: { label: "Same family, not confirmed", tone: "amber" },
  NOT_STATED: { label: "Not stated", tone: "amber" }, UNVERIFIABLE: { label: "Cannot be verified", tone: "neutral" }, NOT_A_PAIR: { label: "Not a module/system pair", tone: "neutral" },
};

function Picker({ label, value, onChange, products }: { label: string; value: string; onChange: (v: string) => void; products: ProductSummary[] }) {
  return (
    <label className="block"><span className="label">{label}</span>
      <select className="input" value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">Choose…</option>{products.map((p) => <option key={p.product_id} value={p.product_id}>{p.name}</option>)}
      </select></label>
  );
}

export default function CompatibilityPage() {
  const list = useAsync((s) => api.products({}, s), []);
  const all = list.data?.items ?? [];
  const [module, setModule] = useState("");
  const [system, setSystem] = useState("");
  const [pair, setPair] = useState<ModulePairResponse | null>(null);
  const [product, setProduct] = useState("");
  const [temp, setTemp] = useState("");
  const [ram, setRam] = useState("");
  const [power, setPower] = useState("");
  const [check, setCheck] = useState<CompatibilityResponse | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const guard = async (fn: () => Promise<void>) => { setError(null); try { await fn(); } catch (e) { setError(asApiError(e)); } };
  const requirements = (): Requirements => ({
    ...(temp !== "" && { min_temp_c_lte: Number(temp) }), ...(ram !== "" && { min_ram_gb: Number(ram) }), ...(power !== "" && { max_power_w: Number(power) }),
  });

  return (
    <>
      <PageHeader eyebrow="Compatibility" title="Technical compatibility" subtitle="Based only on what datasheets state. Missing information is reported as unverified, never assumed." />
      {list.loading && <Skeleton className="h-32" />}
      {list.error && <ErrorBanner error={list.error} onRetry={list.reload} />}
      {error && <div className="mb-4"><ErrorBanner error={error} /></div>}
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="surface space-y-4 p-5" aria-label="Module and system">
          <h2 className="text-lg">Module ↔ system</h2>
          <Picker label="Compute module" value={module} onChange={(v) => { setModule(v); setPair(null); }} products={all.filter((p) => p.category === "module")} />
          <Picker label="System or kit" value={system} onChange={(v) => { setSystem(v); setPair(null); }} products={all.filter((p) => p.category !== "module")} />
          <Button variant="primary" disabled={!module || !system} onClick={() => guard(async () => setPair(await api.modulePair(module, system)))}>Check pair</Button>
          {pair && (
            <div className="space-y-2 rounded-xl bg-sunken p-4 text-sm" role="status">
              <Badge tone={VERDICT[pair.verdict].tone}>{VERDICT[pair.verdict].label}</Badge>
              <p>{pair.summary}</p>
              <ul className="space-y-1">{pair.evidence.map((s) => <li key={s.spec_id} className="flex flex-wrap items-center gap-2 text-xs"><span className="text-muted">{s.attribute}:</span><span className="num">{s.value}</span><SourceChip productId={all.find((p) => p.datasheet === s.source.datasheet)?.product_id ?? system} source={s.source} compact /></li>)}</ul>
              <p className="text-xs text-subtle">Does not verify carrier pinout, thermal design, power delivery or software support.</p>
            </div>
          )}
        </section>
        <section className="surface space-y-4 p-5" aria-label="Deployment requirements">
          <h2 className="text-lg">Deployment requirements</h2>
          <Picker label="Product" value={product} onChange={(v) => { setProduct(v); setCheck(null); }} products={all} />
          <div className="grid grid-cols-3 gap-3">
            <label className="block"><span className="label">Down to °C</span><input className="input num" type="number" value={temp} onChange={(e) => setTemp(e.target.value)} /></label>
            <label className="block"><span className="label">Memory ≥ GB</span><input className="input num" type="number" min={0} value={ram} onChange={(e) => setRam(e.target.value)} /></label>
            <label className="block"><span className="label">Power ≤ W</span><input className="input num" type="number" min={0} value={power} onChange={(e) => setPower(e.target.value)} /></label>
          </div>
          <Button variant="primary" disabled={!product || Object.keys(requirements()).length === 0} onClick={() => guard(async () => setCheck(await api.checkRequirements(product, requirements())))}>Check product</Button>
          {check && (
            <div className="space-y-2 rounded-xl bg-sunken p-4 text-sm" role="status">
              <Badge tone={check.overall === "COMPATIBLE" ? "green" : check.overall === "INCOMPATIBLE" ? "red" : "amber"}>{check.overall === "COMPATIBLE" ? "Meets all requirements" : check.overall === "INCOMPATIBLE" ? "Misses a requirement" : "Needs verification"}</Badge>
              <ul className="space-y-1.5">{check.criteria.map((c) => <li key={c.requirement}><span className="font-medium">{c.label}</span> — <span className="text-muted">{c.detail}</span></li>)}</ul>
            </div>
          )}
        </section>
      </div>
    </>
  );
}
