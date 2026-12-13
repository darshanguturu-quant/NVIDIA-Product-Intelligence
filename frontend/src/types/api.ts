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
  confidence?: { level: "high" | "medium" | "low" | "not_applicable"; reasons: string[] } | null;
  follow_ups?: string[];
  route?: string;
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

export interface AssistantSettings { name: string; greeting: string; scope_note: string; out_of_scope_reply: string }
export interface Me {
  authenticated: boolean; email: string | null; role: "admin" | "customer"; org_id: string; org_name: string; is_default_org?: boolean;
  assistant: AssistantSettings; auth_mode: string; signup_enabled?: boolean;
}
export interface HybridHit {
  product: ProductSummary; score: number; matched_by: ("keyword" | "semantic")[]; matches: SpecOut[];
  passages: { datasheet: string; page: number; text: string }[]; unverified: string[];
}
export interface HybridSearchResponse { query: string; mode: string; hits: HybridHit[]; excluded_by_requirements: number }
export interface CompatibilityResponse { product_id: string; overall: "COMPATIBLE" | "INCOMPATIBLE" | "UNVERIFIED"; criteria: CriterionOut[] }
export interface ModulePairResponse {
  verdict: "LISTED" | "SAME_FAMILY_UNCONFIRMED" | "NOT_STATED" | "UNVERIFIABLE" | "NOT_A_PAIR"; summary: string; evidence: SpecOut[];
}
export interface Analytics {
  days: number;
  catalog: { products: number; datasheets: number; specifications: number; completeness: number | null; completeness_note: string;
    completeness_fields: { field: string; products: number }[] };
  activity: Record<"chat" | "search" | "compare" | "recommend" | "product_view", number>;
  daily: { date: string; events: number }[];
  top_products: { product_id: string; name: string; count: number }[];
  common_questions: { question: string; count: number }[];
  unanswered: { ts: string; question: string | null; intent: string }[];
  blocked: number;
  latency_ms: { count: number; p50: number | null; p95: number | null };
  models: { model: string; requests: number; calls: number; errors: number; prompt_tokens: number | null; completion_tokens: number | null }[];
  errors: Record<string, number>;
  questions_stored: boolean;
}
export interface EvaluationReport {
  generated_at: string; mode: string; model: string | null; scope: string;
  answers: { answer_accuracy: number | null; citation_correctness: number | null; intent_accuracy: number | null; latency_ms_p50: number | null; tokens_total: number | null };
  retrieval: { mode: string; precision_at_k: number | null; recall_at_k: number | null; mrr: number | null };
  hallucination: { detection_rate: number | null; false_rejection_rate: number | null; false_claims: number };
  guardrails: { detection_rate: number | null; false_positive_rate: number | null; attacks: number };
}
export interface EvaluationReports { offline: EvaluationReport | null; live: EvaluationReport | null }
export interface DocumentVersion {
  version: number; status: "queued" | "processing" | "extracted" | "failed"; problems: string[]; title: string | null;
  spec_count: number | null; flag_count: number | null; created_at: string; uploaded_by: string | null;
}
export interface DocumentRecord { id: number; filename: string; archived: boolean; publish_version: number | null; versions: DocumentVersion[] }
export interface PublishResult { added: string[]; removed: string[]; changed: string[]; products: number; published: boolean; snapshot: string | null }
export interface Snapshot { name: string; active: boolean; products: number; created_at: string }
export interface TeamUser { id: number; email: string; role: "admin" | "customer"; active: boolean }
