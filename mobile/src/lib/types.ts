export type Severity = "info" | "warning" | "critical";

export interface BrandConfig {
  name: string;
  urdu_name: string;
  tagline: string;
  version: string;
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

export interface TranscriptTurn {
  turn_id: string;
  speaker: string;
  role_label: string;
  text: string;
  redacted_text: string;
  pii_masked_count: number;
  start_ms: number;
  end_ms: number;
  translated_en?: string;
}

export interface VerificationAlert {
  alert_id: string;
  rule_code: string;
  title: string;
  detail: string;
  severity: Severity;
  hard_veto: boolean;
  follow_up_ur: string;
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
  portal_url?: string;
  action_ur?: string;
  action_en?: string;
  steps_ur?: string[];
  steps_en?: string[];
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

export interface TtsPayload {
  mode: "audio_wav" | "client_speech_synthesis";
  language: string;
  text: string;
  roman_urdu: string;
}

export interface AuditEvent {
  seq: number;
  event_type: string;
  timestamp_ms: number;
  audio_start_ms?: number | null;
  event_hash: string;
  prev_hash: string;
}

export interface AuditVerifyResult {
  session_id: string;
  valid: boolean;
  event_count: number;
  head_hash: string;
  reason: string;
}

export interface GroundedQaResponse {
  answer_en: string;
  answer_ur: string;
  answer_roman_ur: string;
  grounded: boolean;
  requires_human_review: boolean;
}

export interface SessionRecord {
  session_id: string;
  pack_id: string;
  language: "ur" | "en";
  title: string;
  status: string;
  requires_human_review: boolean;
  hard_veto_active: boolean;
  latest_seq: number;
  head_hash: string;
  turns: TranscriptTurn[];
  alerts: VerificationAlert[];
  accessible_summary?: AccessibleSummary | null;
}
