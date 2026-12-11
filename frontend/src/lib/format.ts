import type { Category, CriterionStatus, FigureOut, Recommendation } from "@/types/api";

export const CATEGORY_LABEL: Record<string, string> = {
  module: "Module", developer_kit: "Developer kit", board_kit: "Board kit", system: "Complete system", unknown: "Unclassified",
};
export const CATEGORY_HINT: Record<string, string> = {
  module: "NVIDIA system-on-module", developer_kit: "Development kit (includes a module)",
  board_kit: "Board kit", system: "Third-party industrial system built on a Jetson module", unknown: "",
};
export const CATEGORIES: Category[] = ["module", "developer_kit", "board_kit", "system"];

export const METRIC_LABEL: Record<string, string> = {
  AI_TOPS: "AI performance (TOPS)", FP4_TFLOPS: "FP4 AI performance (TFLOPS)", FP32_TFLOPS: "FP32 performance (TFLOPS)",
};
export const METRIC_SHORT: Record<string, string> = { AI_TOPS: "TOPS", FP4_TFLOPS: "FP4 TFLOPS", FP32_TFLOPS: "FP32 TFLOPS" };

export const FIT_LABEL: Record<Recommendation["fit"], string> = {
  FULL_MATCH: "Confirmed match", MATCH_PENDING_VERIFICATION: "Needs verification", PARTIAL_MATCH: "Partial match",
};
export const STATUS_LABEL: Record<CriterionStatus, string> = { MET: "Confirmed", UNVERIFIED: "Unverified", NOT_MET: "Not met" };

/** Qualifiers exactly as the datasheet states them; unknown basis is shown, never hidden. */
export function basisChips(f: FigureOut): { text: string; warn?: boolean }[] {
  const chips: { text: string; warn?: boolean }[] = [];
  if (f.metric === "FP32_TFLOPS" && !f.basis.precision) return chips;
  if (f.basis.precision) chips.push({ text: f.basis.precision });
  if (f.basis.sparsity) chips.push({ text: f.basis.sparsity });
  if (f.mode === "super") chips.push({ text: "Super mode" });
  else if (f.basis.mode === "base") chips.push({ text: "Base mode" });
  if (f.metric === "AI_TOPS" && f.basis.source === "unstated") chips.push({ text: "basis not stated", warn: true });
  if (f.basis.source === "summary") chips.push({ text: "basis from summary text" });
  return chips;
}

export function pageLabel(file: string, page: number) {
  return `${file.replace(/_datasheet\.pdf$/i, "").replace(/_/g, " ")} · p.${page}`;
}

export function groupBy<T>(items: T[], key: (t: T) => string): [string, T[]][] {
  const m = new Map<string, T[]>();
  for (const i of items) {
    const k = key(i);
    m.set(k, [...(m.get(k) ?? []), i]);
  }
  return [...m.entries()];
}
