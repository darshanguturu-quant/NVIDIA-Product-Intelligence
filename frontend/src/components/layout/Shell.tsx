import clsx from "clsx";
import { Bot, GitCompareArrows, Home, LayoutGrid, Moon, Sparkles, Sun, type LucideIcon } from "lucide-react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useCompareSelection } from "@/hooks/useCompareSelection";
import { useTheme } from "@/hooks/useTheme";

const NAV: { to: string; label: string; short: string; end?: boolean; Icon: LucideIcon }[] = [
  { to: "/assistant", label: "AI Assistant", short: "Assistant", Icon: Bot },
  { to: "/catalog", label: "Catalog", short: "Catalog", Icon: LayoutGrid },
  { to: "/compare", label: "Compare", short: "Compare", Icon: GitCompareArrows },
  { to: "/recommend", label: "Recommend", short: "Recommend", Icon: Sparkles },
];

function Logo() {
  return (
    <div className="flex items-center gap-3">
      <div className="relative grid h-9 w-9 place-items-center rounded-xl bg-accent text-accent-on shadow-glow" aria-hidden>
        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><path d="M4 18V7l6 8V7M13 7h3a4.5 4.5 0 010 9h-3zM21 7v9" /></svg>
      </div>
      <div className="leading-tight">
        <p className="text-sm font-semibold tracking-tight">NVIDIA Marketplace</p>
        <p className="hidden text-2xs text-subtle lg:block">Jetson &amp; IGX product assistant</p>
      </div>
    </div>
  );
}

export function ThemeToggle() {
  const { theme, toggle } = useTheme();
  return (
    <button onClick={toggle} aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"} aria-pressed={theme === "dark"}
      className="grid h-9 w-9 place-items-center rounded-xl border border-line bg-surface text-muted transition hover:border-line-strong hover:text-fg">
      {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
    </button>
  );
}

export function Shell() {
  const cmp = useCompareSelection();
  const nav = useNavigate();
  const { pathname } = useLocation();
  const home = pathname === "/";
  return (
    <div className="relative flex min-h-screen flex-col">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-lg focus:bg-surface focus:p-2">Skip to content</a>
      <header className="sticky top-0 z-30 border-b border-line bg-bg/75 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-7xl items-center gap-4 px-4 sm:px-6">
          <NavLink to="/" aria-label="Home"><Logo /></NavLink>
          <nav aria-label="Main" className="ml-4 hidden items-center gap-1 md:flex">
            {NAV.map((n) => (
              <NavLink key={n.to} to={n.to} end={n.end}
                className={({ isActive }) => clsx("relative whitespace-nowrap rounded-lg px-3.5 py-2 text-sm font-medium transition", isActive ? "text-fg" : "text-muted hover:text-fg")}>
                {({ isActive }) => (<>{n.label}<span aria-hidden className={clsx("absolute inset-x-3 -bottom-[17px] h-0.5 rounded-full bg-accent transition-all duration-300", isActive ? "opacity-100" : "scale-x-0 opacity-0")} /></>)}
              </NavLink>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-2">
            <button onClick={() => nav("/compare")} aria-label={`Comparison list: ${cmp.ids.length} selected`}
              className="inline-flex h-9 items-center gap-2 rounded-xl border border-line bg-surface px-3 text-xs font-medium text-muted transition hover:border-accent/60 hover:text-fg">
              <GitCompareArrows className="h-4 w-4" /><span className="hidden sm:inline">Comparison</span>
              <span className={clsx("num min-w-5 rounded-md px-1.5 text-center text-2xs font-semibold transition", cmp.ids.length ? "bg-accent text-accent-on" : "bg-sunken text-subtle")}>{cmp.ids.length}</span>
            </button>
            <ThemeToggle />
          </div>
        </div>
      </header>

      <main id="main" key={pathname.split("/")[1]} className={clsx("w-full flex-1 animate-fade-in", home ? "pb-20 md:pb-0" : "mx-auto max-w-7xl px-4 pb-28 pt-8 sm:px-6 md:pb-12 md:pt-10")}><Outlet /></main>

      <footer className="hidden border-t border-line md:block">
        <p className="mx-auto max-w-7xl px-6 py-5 text-xs leading-relaxed text-subtle">
          Every specification is read from the validated product catalog and cited to its datasheet and page. Information not in the catalog is reported as unavailable, never estimated.
        </p>
      </footer>

      {/* Mobile: app-style bottom tab bar */}
      <nav aria-label="Main (mobile)" className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-bg/85 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl md:hidden">
        <ul className="mx-auto grid max-w-md grid-cols-5">
          {[{ to: "/", label: "Home", short: "Home", end: true, Icon: Home }, ...NAV].map((n) => (
            <li key={n.to}>
              <NavLink to={n.to} end={n.end} className={({ isActive }) => clsx("flex flex-col items-center gap-1 py-2.5 text-2xs font-medium transition", isActive ? "text-accent-strong" : "text-subtle")}>
                {({ isActive }) => (<><n.Icon className={clsx("h-5 w-5 transition", isActive && "scale-110")} />{n.short}</>)}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}
