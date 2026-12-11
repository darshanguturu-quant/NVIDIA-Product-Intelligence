import clsx from "clsx";
import type { ReactNode } from "react";

/** Checkbox styled as a toggle pill. The real <input type=checkbox> stays in the DOM for keyboard + screen readers. */
export function CheckPill({ checked, onChange, children, disabled }: { checked: boolean; onChange: () => void; children: ReactNode; disabled?: boolean }) {
  return (
    <label className={clsx("cursor-pointer select-none", disabled && "cursor-not-allowed opacity-50")}>
      <input type="checkbox" className="peer sr-only" checked={checked} onChange={onChange} disabled={disabled} />
      <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-3 py-1.5 text-xs font-medium text-muted transition hover:border-line-strong peer-checked:border-accent/70 peer-checked:bg-accent-soft peer-checked:text-accent-strong peer-focus-visible:ring-2 peer-focus-visible:ring-accent">
        {children}
      </span>
    </label>
  );
}
