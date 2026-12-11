import clsx from "clsx";
import { GitCompareArrows, X } from "lucide-react";
import { NavLink, Outlet, useNavigate } from "react-router-dom";
import { Button } from "@/components/ui";
import { useCompareSelection } from "@/hooks/useCompareSelection";

const NAV = [
  { to: "/", label: "AI Assistant", end: true },
  { to: "/catalog", label: "Catalog" },
  { to: "/compare", label: "Compare" },
  { to: "/recommend", label: "Recommend" },
];

function Logo() {
  return (
    <div className="flex items-center gap-2.5">
      <div className="grid h-8 w-8 place-items-center rounded-lg bg-nv text-ink-950" aria-hidden>
        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><path d="M4 18V7l6 8V7M13 7h3a4.5 4.5 0 010 9h-3zM21 7v9" /></svg>
      </div>
      <div className="leading-tight">
        <p className="text-sm font-semibold text-white">NVIDIA Marketplace</p>
        <p className="text-[11px] text-ink-400">Jetson &amp; IGX product assistant</p>
      </div>
    </div>
  );
}

export function Shell() {
  const cmp = useCompareSelection();
  const nav = useNavigate();
  return (
    <div className="flex min-h-screen flex-col">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:m-2 focus:rounded focus:bg-white focus:p-2">Skip to content</a>
      <header className="sticky top-0 z-30 border-b border-ink-800 bg-ink-950">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-8 gap-y-2 px-4 py-3 sm:px-6">
          <Logo />
          <nav aria-label="Main" className="order-3 -mx-1 flex w-full gap-1 overflow-x-auto sm:order-none sm:mx-0 sm:w-auto">
            {NAV.map((n) => (
              <NavLink key={n.to} to={n.to} end={n.end}
                className={({ isActive }) => clsx("whitespace-nowrap rounded-md px-3 py-1.5 text-sm font-medium transition", isActive ? "bg-ink-800 text-nv" : "text-ink-300 hover:bg-ink-800 hover:text-white")}>
                {n.label}
              </NavLink>
            ))}
          </nav>
          <button onClick={() => nav("/compare")} className="ml-auto inline-flex items-center gap-1.5 rounded-md border border-ink-700 px-2.5 py-1.5 text-xs font-medium text-ink-200 hover:border-nv hover:text-nv" aria-label={`Comparison list: ${cmp.ids.length} selected`}>
            <GitCompareArrows className="h-4 w-4" /> Comparison
            <span className={clsx("rounded px-1.5 text-[11px]", cmp.ids.length ? "bg-nv text-ink-950" : "bg-ink-800 text-ink-400")}>{cmp.ids.length}</span>
          </button>
        </div>
      </header>
      <main id="main" className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 sm:py-8"><Outlet /></main>
      <footer className="border-t border-ink-200 bg-white">
        <p className="mx-auto max-w-7xl px-4 py-4 text-xs text-ink-500 sm:px-6">
          Every specification is read from the validated product catalog and cited to its datasheet and page. Information not in the catalog is reported as unavailable, never estimated.
        </p>
      </footer>
    </div>
  );
}

export function SelectionTray({ names, onClear }: { names: string[]; onClear: () => void }) {
  return (
    <div className="flex items-center gap-2 text-xs text-ink-600">{names.join(", ")}<Button size="sm" variant="ghost" onClick={onClear} aria-label="Clear selection"><X className="h-3 w-3" /></Button></div>
  );
}
