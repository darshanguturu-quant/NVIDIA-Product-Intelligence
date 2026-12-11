import clsx from "clsx";
import { AlertTriangle, Loader2, WifiOff } from "lucide-react";
import type { ButtonHTMLAttributes, ReactNode } from "react";
import { ApiError } from "@/services/api";

export function Button({ variant = "secondary", size = "md", className, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "secondary" | "ghost" | "dark"; size?: "sm" | "md" }) {
  return (
    <button
      {...p}
      className={clsx(
        "group/btn inline-flex select-none items-center justify-center gap-2 whitespace-nowrap rounded-xl font-medium transition duration-150 active:scale-[.98] disabled:cursor-not-allowed disabled:opacity-45 disabled:active:scale-100",
        size === "sm" ? "px-3 py-1.5 text-xs" : "px-4 py-2.5 text-sm",
        variant === "primary" && "bg-accent text-accent-on shadow-[0_1px_0_rgb(255_255_255/.25)_inset] hover:brightness-110 hover:shadow-glow",
        variant === "dark" && "bg-inverse text-on-inverse hover:opacity-90",
        variant === "secondary" && "border border-line bg-surface text-fg hover:border-line-strong hover:bg-sunken",
        variant === "ghost" && "text-muted hover:bg-sunken hover:text-fg",
        className,
      )}
    />
  );
}

type Tone = "neutral" | "green" | "amber" | "red" | "blue" | "dark";
const TONES: Record<Tone, string> = {
  neutral: "bg-sunken text-muted ring-line", green: "bg-accent-soft text-accent-strong ring-accent/30",
  amber: "bg-warn-soft text-warn ring-warn-line", red: "bg-danger-soft text-danger ring-danger-line",
  blue: "bg-info-soft text-info ring-info-line", dark: "bg-inverse text-on-inverse ring-inverse dark:bg-raised dark:text-fg dark:ring-line-strong",
};
export function Badge({ tone = "neutral", children, className, title }: { tone?: Tone; children: ReactNode; className?: string; title?: string }) {
  return <span title={title} className={clsx("inline-flex items-center gap-1 whitespace-nowrap rounded-md px-1.5 py-0.5 text-2xs font-medium ring-1 ring-inset", TONES[tone], className)}>{children}</span>;
}

export function Spinner({ className }: { className?: string }) {
  return <Loader2 aria-label="Loading" className={clsx("animate-spin text-accent", className ?? "h-5 w-5")} />;
}
export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={clsx("skeleton rounded-lg", className ?? "h-4 w-full")} />;
}

export function EmptyState({ icon, title, children, action }: { icon?: ReactNode; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="surface animate-scale-in relative flex flex-col items-center gap-2 overflow-hidden px-6 py-14 text-center">
      <div aria-hidden className="aurora pointer-events-none absolute inset-x-0 top-0 h-32 opacity-60" />
      {icon && <div className="relative mb-1 grid h-12 w-12 place-items-center rounded-2xl border border-line bg-sunken text-muted">{icon}</div>}
      <h3 className="relative text-base font-semibold">{title}</h3>
      {children && <p className="relative max-w-md text-sm text-muted">{children}</p>}
      {action && <div className="relative mt-3">{action}</div>}
    </div>
  );
}

/** Renders any ApiError with the backend's code + message; offers retry. */
export function ErrorBanner({ error, onRetry, title, children }: { error: ApiError; onRetry?: () => void; title?: string; children?: ReactNode }) {
  const offline = error.isNetwork;
  return (
    <div role="alert" className="animate-fade-in flex gap-3 rounded-2xl border border-danger-line bg-danger-soft p-4 text-sm text-fg">
      {offline ? <WifiOff className="mt-0.5 h-4 w-4 shrink-0 text-danger" /> : <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-danger" />}
      <div className="min-w-0 flex-1">
        <p className="font-semibold text-danger">{title ?? (offline ? "Backend unavailable" : "Something went wrong")}</p>
        <p className="mt-0.5 break-words text-fg/90">{error.message}</p>
        <p className="mt-1 text-xs text-muted">Error code: <code>{error.code}</code>{error.status ? ` · HTTP ${error.status}` : ""}</p>
        {children}
        {onRetry && <Button size="sm" className="mt-3" onClick={onRetry}>Try again</Button>}
      </div>
    </div>
  );
}

export function PageHeader({ eyebrow, title, subtitle, actions }: { eyebrow?: string; title: string; subtitle?: string; actions?: ReactNode }) {
  return (
    <div className="animate-fade-up mb-8 flex flex-wrap items-end justify-between gap-4">
      <div>
        {eyebrow && <p className="eyebrow mb-2">{eyebrow}</p>}
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">{title}</h1>
        {subtitle && <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted sm:text-base">{subtitle}</p>}
      </div>
      {actions}
    </div>
  );
}

export function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="rounded-md border border-line bg-sunken px-1.5 py-0.5 font-mono text-2xs text-muted">{children}</kbd>;
}

/** Circular progress (confirmed / total). Purely presentational: the numbers come from the backend. */
export function Ring({ value, total, size = 56, label }: { value: number; total: number; size?: number; label?: string }) {
  const r = (size - 8) / 2, len = 2 * Math.PI * r, frac = total ? value / total : 0, off = len * (1 - frac);
  const color = frac === 1 ? "rgb(var(--accent))" : frac === 0 ? "rgb(var(--danger))" : "rgb(var(--warn))";
  return (
    <div className="relative grid shrink-0 place-items-center" style={{ width: size, height: size }} role="img" aria-label={label ?? `${value} of ${total} confirmed`}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgb(var(--line))" strokeWidth="4" />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth="4" strokeLinecap="round" strokeDasharray={len}
          className="animate-ring" style={{ ["--ring-len" as string]: len, ["--ring-off" as string]: off, strokeDashoffset: off }} />
      </svg>
      <span className="num absolute text-xs font-semibold">{value}/{total}</span>
    </div>
  );
}
