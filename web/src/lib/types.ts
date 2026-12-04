export type Severity = "info" | "warning" | "critical";
export type VerificationStatus =
  | "verified"
  | "warning"
  | "hard_veto"
  | "requires_human_review";

export interface BrandConfig {
  name: string;
  urdu_name: string;
  tagline: string;
  version: string;
}

export interface TokenTelemetry {
  calls: number;
  cache_hits: number;
  cache_entries?: number;
  deterministic_bypasses: number;
  prompt_tokens: number;
  output_tokens: number;
  total_tokens: number;
  cached_tokens: number;
  estimated_tokens_saved: number;
  estimated_cost_usd: number;
  avg_latency_ms: number;
}

export interface ReadyzStatus {
  status: string;
  storage: {
    backend: string;
    ok: boolean;
    pack_count: number;
  };
  model_router: {
    active_tier: string;
    vertex_configured: boolean;
    healthy_gemini_keys: number;
    total_gemini_keys: number;
    fallback_configured: boolean;
    embedding_backend: string;
    token_telemetry?: TokenTelemetry;
  };
  speechmatics_configured: boolean;
  rag_confidence_threshold: number;
  max_verification_loops: number;
}

export interface PackSummary {
  pack_id: string;
  name: string;
  short_name: string;
  industry: string;
  description: string;
  language_default: "ur" | "en";
  speaker_roles: Record<string, string>;
  is_custom: boolean;
  vocab_count: number;
  rule_count: number;
}

export interface IndustryPack extends PackSummary {
  dense_weight: number;
  sparse_weight: number;
  pii_redaction_enabled: boolean;
  additional_vocab: { content: string; sounds_like: string[] }[];
  rules: {
    brand_generics: { brand: string; generic: string; drug_class: string }[];
    checklists: {
      id: string;
      label: string;
      keywords: string[];
      hard_veto: boolean;
      severity: Severity;
      follow_up_ur: string;
    }[];
    numeric_thresholds: {
      field: string;
      label: string;
      min_value?: number | null;
      max_value?: number | null;
      severity: Severity;
      hard_veto: boolean;
    }[];
    spoken_vs_doc_fields: {
      field: string;
      label: string;
      tolerance_pct: number;
      severity: Severity;
      hard_veto: boolean;
    }[];
  };
  sample_scenario?: {
    title: string;
    language: "ur" | "en";
  } | null;
}

export interface TranscriptTurn {
  turn_id: string;
  speaker: string;
  role_label: string;
  text: string;
  redacted_text: string;
  pii_masked_count: number;
  start_ms: number;
  end_ms: number;
  confidence: number;
  translated_en: string;
  created_at_ms: number;
}

export interface EvidenceDocument {
  evidence_id: string;
  doc_type: string;
  title: string;
  extracted_fields: Record<string, unknown>;
  raw_text: string;
  blob_key?: string | null;
  created_at_ms: number;
}

export interface VerificationAlert {
  alert_id: string;
  tier: "tier1_deterministic" | "tier2_rag" | "tier3_hitl";
  rule_code: string;
  title: string;
  detail: string;
  severity: Severity;
  hard_veto: boolean;
  audio_start_ms?: number | null;
  field_diff: Record<string, unknown>;
  follow_up_ur: string;
}

export interface RagCitation {
  chunk_id: string;
  doc_id: string;
  title: string;
  section: string;
  excerpt: string;
  dense_score: number;
  sparse_score: number;
  fused_score: number;
  embedding_model: string;
  embedding_version: string;
}

export interface RagSearchResult {
  pack_id: string;
  query: string;
  citations: RagCitation[];
  top_score: number;
  threshold: number;
  requires_human_review: boolean;
}

export interface AgentTraceStep {
  step_id: string;
  tool_name: string;
  summary: string;
  status: "ok" | "warning" | "veto" | "escalated";
  duration_ms: number;
  timestamp_ms: number;
}

export interface PictorialCardItem {
  icon: string;
  label_en: string;
  label_ur: string;
  detail: string;
  severity: Severity;
}

export interface EscalationRoute {
  authority: string;
  helpline: string;
  portal_url: string;
  steps_en: string[];
  steps_ur: string[];
}

export interface AccessibleSummary {
  urdu_script: string;
  roman_urdu: string;
  english_summary: string;
  cards: PictorialCardItem[];
  escalation?: EscalationRoute | null;
  critic_passed?: boolean;
  critic_loops?: number;
}

export interface AuditEvent {
  seq: number;
  session_id: string;
  event_type: string;
  timestamp_ms: number;
  audio_start_ms?: number | null;
  audio_end_ms?: number | null;
  speaker?: string | null;
  role_label?: string | null;
  payload: Record<string, unknown>;
  prev_hash: string;
  event_hash: string;
}

export interface AuditVerifyResult {
  session_id: string;
  valid: boolean;
  event_count: number;
  head_hash: string;
  broken_seq?: number | null;
  reason: string;
}

export interface SessionIntelligenceReport {
  session_id: string;
  overall_sentiment: "positive" | "neutral" | "negative" | "urgent";
  stress_score: number;
  topics: string[];
  summary_en: string;
  summary_ur: string;
  sentiment_engine: string;
  pii_redacted_count: number;
}

export interface GroundedQaResponse {
  session_id: string;
  question: string;
  answer_en: string;
  answer_ur: string;
  answer_roman_ur: string;
  grounded: boolean;
  requires_human_review: boolean;
  citations: RagCitation[];
}

export interface SessionRecord {
  session_id: string;
  pack_id: string;
  language: "ur" | "en";
  operator_name: string;
  title: string;
  status: VerificationStatus;
  requires_human_review: boolean;
  hard_veto_active: boolean;
  latest_seq: number;
  head_hash: string;
  turns: TranscriptTurn[];
  evidence: EvidenceDocument[];
  alerts: VerificationAlert[];
  rag_citations: RagCitation[];
  agent_trace: AgentTraceStep[];
  human_decisions: Record<string, unknown>[];
  accessible_summary?: AccessibleSummary | null;
  created_at_ms: number;
  updated_at_ms: number;
}

export interface IclExample {
  id: string;
  tags: string[];
  input: string;
  reasoning: string;
  urdu_guidance: string;
  action_status: string;
}

export interface EvalCaseResult {
  case_id: string;
  pack_id: string;
  query: string;
  expected_in_domain: boolean;
  passed: boolean;
  top_score: number;
  requires_human_review: boolean;
  isolated: boolean;
  icl_selected_ids: string[];
  top_section: string;
}

export interface StrategyPillarSummary {
  pillar_id: string;
  name: string;
  status: string;
  hallucination_risk: string;
  urdu_code_switch_support: string;
  notes: string;
}

export interface ColabEvalMetrics {
  strict_json_validity_rate: number;
  parseable_json_rate: number;
  status_accuracy: number;
  status_macro_f1: number;
  hard_veto_recall: number;
  alert_code_f1: number;
  avg_latency_ms: number;
  per_pack_macro_f1?: Record<string, number>;
}

export interface ColabBenchmarkData {
  model: string;
  base_model: string;
  method?: string;
  gpu_name?: string;
  vram_gb?: number;
  train_samples?: number;
  val_samples?: number;
  test_samples: number;
  trainable_params?: number;
  total_params?: number;
  trainable_pct?: number;
  train_seconds?: number;
  final_train_loss?: number;
  json_validity_rate: number;
  status_macro_f1: number;
  avg_latency_ms: number;
  base?: ColabEvalMetrics;
  fine_tuned?: ColabEvalMetrics;
  deltas?: Record<string, number>;
}

export interface BenchmarkReport {
  total_cases: number;
  recall_at_3: number;
  pack_isolation_rate: number;
  abstention_precision: number;
  icl_packs_loaded: number;
  icl_total_examples: number;
  dataset_counts: Record<string, number>;
  colab_benchmark?: ColabBenchmarkData | null;
  token_telemetry?: TokenTelemetry;
  strategy_matrix: StrategyPillarSummary[];
  cases: EvalCaseResult[];
}

export interface StrategyColumnResult {
  strategy: string;
  latency_ms: number;
  answer: string;
  urdu_guidance: string;
  confidence?: number | null;
  hard_veto: boolean;
  requires_human_review: boolean;
  prompt_tokens?: number;
  output_tokens?: number;
  cache_hit?: boolean;
  icl_examples: IclExample[];
  citations: RagCitation[];
  alerts: string[];
}

export interface StrategyCompareResponse {
  pack_id: string;
  query: string;
  columns: StrategyColumnResult[];
}

