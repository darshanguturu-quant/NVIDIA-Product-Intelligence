/** Mirrors the FastAPI/Pydantic schemas in backend/app/schemas. The backend is the source of truth. */

export type Category = "module" | "developer_kit" | "board_kit" | "system";
export type Severity = "CONFLICT" | "AMBIGUOUS" | "INFO";
export type CriterionStatus = "MET" | "NOT_MET" | "UNVERIFIED";
export type AiMetric = "AI_TOPS" | "FP4_TFLOPS" | "FP32_TFLOPS";

export interface SourceRef {
  datasheet: string;
  page: number;
  attribute: string;
  value: string | null;
  spec_id: string;
}
export interface SpecOut {
  spec_id: string;
  spec_type: string;
  attribute: string;
  value: string | null;
  source: SourceRef;
  flag_ids: string[];
}
export interface FlagOut {
  flag_id: string;
  product_id: string;
  severity: Severity;
  kind: string;
  attribute: string | null;
  message: string;
  source_pdf: string;
  page: number;
}
export interface BasisOut {
  precision: string | null;
  sparsity: string | null;
  mode: string | null;
  source: "table" | "summary" | "attribute" | "unstated";
  text: string | null;
}
export interface FigureOut {
  metric: AiMetric;
  attribute: string;
  value: string | null;
  number: number;
  unit: string;
  mode: string | null;
  basis: BasisOut;
  spec: SpecOut;
}
export interface ProductSummary {
  product_id: string;
  name: string;
  category: Category | "unknown";
  category_basis: string;
  device_type: string | null;
  manufacturer: string | null;
  platform: string | null;
  module_family: string | null;
  product_line: string | null;
  lifecycle: string | null;
  datasheet: string;
  pages: number;
  flag_count: number;
  key_specs: SpecOut[];
  figures: FigureOut[];
}
export interface ProductDetail extends ProductSummary {
  summary: SpecOut | null;
  specs: SpecOut[];
  flags: FlagOut[];
}
export interface CriterionOut {
  requirement: string;
  label: string;
  status: CriterionStatus;
  detail: string;
  evidence: SpecOut[];
  caveats: string[];
  flag_ids: string[];
}
export interface UnverifiedItem {
  product_id: string;
  name: string;
  requirements: string[];
}
export interface ProductList {
  total: number;
  limit: number;
  offset: number;
  items: ProductSummary[];
  unverified: UnverifiedItem[];
  criteria: Record<string, CriterionOut[]>;
}

export interface CompareCell {
  product_id: string;
  present: boolean;
  value: string | null;
  source: SourceRef | null;
  flag_ids: string[];
}
export interface CompareRow {
  spec_type: string;
  attribute: string;
  cells: CompareCell[];
  differs: boolean;
  directly_comparable: boolean;
  comparability_note: string | null;
  higher_is_better: boolean;
  highest_product_ids: string[];
}
export interface CompareResponse {
  products: ProductSummary[];
  rows: CompareRow[];
  warnings: string[];
  flags: FlagOut[];
}

export interface Recommendation {
  rank: number;
  product: ProductSummary;
  fit: "FULL_MATCH" | "MATCH_PENDING_VERIFICATION" | "PARTIAL_MATCH";
  met: CriterionOut[];
  not_met: CriterionOut[];
  unverified: CriterionOut[];
  caveats: string[];
  explanation: string;
}
export interface RecommendResponse {
  requirements_applied: string[];
  recommendations: Recommendation[];
  evaluated: number;
  notes: string[];
}

/** Requirement / filter fields shared by GET /products and POST /recommend (backend QuerySpec). */
export interface Requirements {
  category?: Category[];
  platform?: string;
  manufacturer?: string;
  lifecycle?: string;
  ai_metric?: AiMetric;
  min_ai_performance?: number;
  max_ai_performance?: number;
  ai_precision?: string;
  ai_sparsity?: "sparse" | "dense";
  mode?: "any" | "base" | "super";
  min_ram_gb?: number;
  max_ram_gb?: number;
  max_power_w?: number;
  min_temp_c_lt?: number;
  min_temp_c_lte?: number;
  max_temp_c_gte?: number;
  features?: string[];
  cellular?: string;
  min_gmsl_inputs?: number;
  min_mipi_inputs?: number;
  min_ethernet_ports?: number;
}
export interface ProductQueryParams extends Requirements {
  q?: string;
  sort?: "name" | "relevance" | "ai_tops" | "fp4_tflops" | "fp32_tflops" | "ram_gb" | "power_w";
  order?: "asc" | "desc";
  include_unverified?: boolean;
  limit?: number;
  offset?: number;
}

export interface ChatTurn {
  role: "user" | "assistant";
  content: string;
}
export interface Citation {
  n: number;
  product_id: string;
  product_name: string;
  source: SourceRef;
}
export interface Clarification {
  question: string;
  options: { product_id: string; name: string }[];
}
export interface Grounding {
  status: "verified" | "template_fallback" | "deterministic";
  checks: string[];
  attempts: number;
}
export interface ChatResponse {
  answer: string;
  intent: string;
  products: ProductSummary[];
  /** product_id -> CONFIRMED | UNVERIFIED | NOT_MET for filter/recommend answers (absent = not applicable). */
  product_statuses?: Record<string, "CONFIRMED" | "UNVERIFIED" | "NOT_MET">;
  sources: Citation[];
  limitations: string[];
  grounding: Grounding;
  clarification: Clarification | null;
  understanding: { intent?: string; requirements?: Requirements; [k: string]: unknown };
  trace: string[];
  model: string | null;
}
export interface AssistantStatus {
  configured: boolean;
  model: string;
  model_available: boolean | null;
  available_models: string[];
  message: string;
}
export interface MetaFilters {
  categories: Category[];
  platforms: string[];
  manufacturers: string[];
  lifecycles: string[];
  features: Record<string, string>;
  cellular: string[];
  ai_metrics: Record<AiMetric, string>;
  modes: string[];
  sort: string[];
  notes: string[];
}
export interface Health {
  status: string;
  catalog: { file: string; products: number; specifications: number; flags: number };
}
