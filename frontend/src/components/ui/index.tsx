import clsx from "clsx";
import { AlertTriangle, Loader2, WifiOff } from "lucide-react";
import type { ButtonHTMLAttributes, ReactNode } from "react";
import { ApiError } from "@/services/api";

export function Button({ variant = "secondary", size = "md", className, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "secondary" | "ghost" | "dark"; size?: "sm" | "md" }) {
  return (
    <button
      {...p}
      className={clsx(
        "inline-flex items-center justify-center gap-2 rounded-lg font-medium transition disabled:cursor-not-allowed disabled:opacity-50",
        size === "sm" ? "px-2.5 py-1.5 text-xs" : "px-3.5 py-2 text-sm",
        variant === "primary" && "bg-nv text-ink-950 hover:bg-nv-dark hover:text-white",
        variant === "dark" && "bg-ink-900 text-white hover:bg-ink-700",
        variant === "secondary" && "border border-ink-300 bg-white text-ink-800 hover:border-ink-400 hover:bg-ink-50",
        variant === "ghost" && "text-ink-600 hover:bg-ink-100",
        className,
      )}
    />
  );
}

type Tone = "neutral" | "green" | "amber" | "red" | "blue" | "dark";
const TONES: Record<Tone, string> = {
  neutral: "bg-ink-100 text-ink-600 ring-ink-200", green: "bg-nv-light text-nv-dark ring-nv/30",
  amber: "bg-amber-50 text-amber-800 ring-amber-200", red: "bg-red-50 text-red-700 ring-red-200",
  blue: "bg-sky-50 text-sky-800 ring-sky-200", dark: "bg-ink-900 text-white ring-ink-900",
};
export function Badge({ tone = "neutral", children, className, title }: { tone?: Tone; children: ReactNode; className?: string; title?: string }) {
  return <span title={title} className={clsx("inline-flex items-center gap-1 whitespace-nowrap rounded-md px-1.5 py-0.5 text-[11px] font-medium ring-1 ring-inset", TONES[tone], className)}>{children}</span>;
}

export function Spinner({ className }: { className?: string }) {
  return <Loader2 aria-label="Loading" className={clsx("animate-spin text-nv-dark", className ?? "h-5 w-5")} />;
}
export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={clsx("skeleton rounded-md", className ?? "h-4 w-full")} />;
}

export function EmptyState({ icon, title, children, action }: { icon?: ReactNode; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="card flex flex-col items-center gap-2 px-6 py-12 text-center">
      {icon && <div className="mb-1 text-ink-400">{icon}</div>}
      <h3 className="text-base font-semibold">{title}</h3>
      {children && <p className="max-w-md text-sm text-ink-500">{children}</p>}
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}

/** Renders any ApiError with the backend's code + message; offers retry. */
export function ErrorBanner({ error, onRetry, title, children }: { error: ApiError; onRetry?: () => void; title?: string; children?: ReactNode }) {
  const offline = error.isNetwork;
  return (
    <div role="alert" className="flex gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900">
      {offline ? <WifiOff className="mt-0.5 h-4 w-4 shrink-0" /> : <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />}
      <div className="min-w-0 flex-1">
        <p className="font-semibold">{title ?? (offline ? "Backend unavailable" : "Something went wrong")}</p>
        <p className="mt-0.5 break-words">{error.message}</p>
        <p className="mt-1 text-xs text-red-700/80">Error code: <code>{error.code}</code>{error.status ? ` · HTTP ${error.status}` : ""}</p>
        {children}
        {onRetry && <Button size="sm" className="mt-3" onClick={onRetry}>Try again</Button>}
      </div>
    </div>
  );
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl font-semibold sm:text-3xl">{title}</h1>
        {subtitle && <p className="mt-1 max-w-3xl text-sm text-ink-500">{subtitle}</p>}
      </div>
      {actions}
    </div>
  );
}
