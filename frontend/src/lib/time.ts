/** A server timestamp (UTC) in the viewer's own time zone. Text that is not a date is shown as it came. */
export function localTime(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}
