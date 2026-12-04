import type {
  AccessibleSummary,
  AuditEvent,
  AuditVerifyResult,
  BenchmarkReport,
  BrandConfig,
  GroundedQaResponse,
  IndustryPack,
  PackSummary,
  RagSearchResult,
  ReadyzStatus,
  SessionIntelligenceReport,
  SessionRecord,
  StrategyCompareResponse,
} from "./types";

export const API_BASE =
  process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, "") || "http://127.0.0.1:8000";

export function wsBaseUrl(): string {
  if (API_BASE.startsWith("https://")) {
    return API_BASE.replace("https://", "wss://");
  }
  return API_BASE.replace("http://", "ws://");
}

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const resp = await fetch(`${API_BASE}${path}`, {
    ...init,
    cache: "no-store",
  });
  if (!resp.ok) {
    const detail = await resp.text();
    throw new Error(`API ${resp.status}: ${detail}`);
  }
  return (await resp.json()) as T;
}

export const api = {
  getBrand: () => requestJson<BrandConfig>("/api/brand"),
  getReadyz: () => requestJson<ReadyzStatus>("/readyz"),
  listPacks: () => requestJson<PackSummary[]>("/api/packs/"),
  getPack: (packId: string) => requestJson<IndustryPack>(`/api/packs/${packId}`),
  createPack: (payload: Record<string, unknown>) =>
    requestJson<IndustryPack>("/api/packs/", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),
  ingestPolicyText: (packId: string, payload: { doc_id: string; title: string; content: string }) =>
    requestJson<{
      pack_id: string;
      doc_id: string;
      chunks_indexed: number;
      skipped_unchanged: boolean;
    }>(`/api/packs/${packId}/policies`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),
  uploadPolicyFile: async (packId: string, docId: string, title: string, file: File) => {
    const fd = new FormData();
    fd.append("doc_id", docId);
    fd.append("title", title);
    fd.append("file", file);
    const resp = await fetch(`${API_BASE}/api/packs/${packId}/policies/upload`, {
      method: "POST",
      body: fd,
    });
    if (!resp.ok) throw new Error(await resp.text());
    return resp.json();
  },
  searchPackRag: (packId: string, query: string, topK = 4) =>
    requestJson<RagSearchResult>(`/api/packs/${packId}/rag/search`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query, top_k: topK }),
    }),
  listSessions: (limit = 20) => requestJson<SessionRecord[]>(`/api/sessions/?limit=${limit}`),
  createSession: (packId: string, language: "ur" | "en" = "ur", operatorName = "Command Operator") =>
    requestJson<SessionRecord>("/api/sessions/", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        pack_id: packId,
        language,
        operator_name: operatorName,
      }),
    }),
  getSession: (sessionId: string) => requestJson<SessionRecord>(`/api/sessions/${sessionId}`),
  getSessionEvents: (sessionId: string, afterSeq = 0) =>
    requestJson<AuditEvent[]>(`/api/sessions/${sessionId}/events?after_seq=${afterSeq}`),
  addTurn: (
    sessionId: string,
    payload: { speaker: string; text: string; start_ms?: number; end_ms?: number }
  ) =>
    requestJson<SessionRecord>(`/api/sessions/${sessionId}/turns`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),
  uploadEvidence: async (sessionId: string, file: File) => {
    const fd = new FormData();
    fd.append("file", file);
    const resp = await fetch(`${API_BASE}/api/sessions/${sessionId}/evidence/upload`, {
      method: "POST",
      body: fd,
    });
    if (!resp.ok) throw new Error(await resp.text());
    return (await resp.json()) as SessionRecord;
  },
  replayScenario: (sessionId: string) =>
    requestJson<SessionRecord>(`/api/sessions/${sessionId}/replay`, { method: "POST" }),
  synthesizeAccessibility: (sessionId: string) =>
    requestJson<AccessibleSummary>(`/api/sessions/${sessionId}/accessibility`, {
      method: "POST",
    }),
  askQa: (sessionId: string, question: string) =>
    requestJson<GroundedQaResponse>(`/api/sessions/${sessionId}/qa`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ question }),
    }),
  runIntelligence: (sessionId: string) =>
    requestJson<SessionIntelligenceReport>(`/api/sessions/${sessionId}/intelligence`, {
      method: "POST",
    }),
  submitHumanReview: (
    sessionId: string,
    decision: "approved_override" | "confirmed_veto" | "clarification_requested",
    notes: string
  ) =>
    requestJson<SessionRecord>(`/api/sessions/${sessionId}/human-review`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        reviewer: "Command Supervisor",
        decision,
        notes,
      }),
    }),
  verifyAudit: (sessionId: string) =>
    requestJson<AuditVerifyResult>(`/api/sessions/${sessionId}/audit/verify`),
  dossierPdfUrl: (sessionId: string) => `${API_BASE}/api/sessions/${sessionId}/dossier.pdf`,
  sampleImageUrl: (packId: string) => `${API_BASE}/api/packs/${packId}/sample-image`,
  runSampleVlm: (sessionId: string) =>
    requestJson<SessionRecord>(`/api/sessions/${sessionId}/evidence/sample`, {
      method: "POST",
    }),
  getEvalBenchmark: () => requestJson<BenchmarkReport>("/api/eval/benchmark"),
  compareStrategies: (packId: string, query: string, speaker = "S1") =>
    requestJson<StrategyCompareResponse>("/api/eval/compare", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pack_id: packId, query, speaker }),
    }),
};
