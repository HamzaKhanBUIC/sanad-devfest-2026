import type {
  AccessibleSummary,
  AuditEvent,
  AuditVerifyResult,
  BrandConfig,
  GroundedQaResponse,
  PackSummary,
  SessionRecord,
  TtsPayload,
} from "./types";

export const DEFAULT_API_URL =
  process.env.EXPO_PUBLIC_API_URL?.replace(/\/$/, "") ||
  "https://sanad-api-p26tplbrua-uc.a.run.app";

export const API_BASE = DEFAULT_API_URL;

export function toWsUrl(httpBase: string): string {
  const clean = httpBase.replace(/\/$/, "");
  if (clean.startsWith("https://")) return clean.replace("https://", "wss://");
  return clean.replace("http://", "ws://");
}

async function fetchJson<T>(baseUrl: string, path: string, init?: RequestInit): Promise<T> {
  const resp = await fetch(`${baseUrl.replace(/\/$/, "")}${path}`, init);
  if (!resp.ok) {
    throw new Error(`HTTP ${resp.status}: ${await resp.text()}`);
  }
  return (await resp.json()) as T;
}

export const mobileApi = {
  getBrand: (baseUrl: string) => fetchJson<BrandConfig>(baseUrl, "/api/brand"),
  listPacks: (baseUrl: string) => fetchJson<PackSummary[]>(baseUrl, "/api/packs/"),
  listSessions: (baseUrl: string) =>
    fetchJson<SessionRecord[]>(baseUrl, "/api/sessions/?limit=15"),
  createSession: (baseUrl: string, packId: string, language: "ur" | "en" = "ur") =>
    fetchJson<SessionRecord>(baseUrl, "/api/sessions/", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        pack_id: packId,
        language,
        operator_name: "Mobile Field Companion",
      }),
    }),
  getSession: (baseUrl: string, sessionId: string) =>
    fetchJson<SessionRecord>(baseUrl, `/api/sessions/${sessionId}`),
  replayScenario: (baseUrl: string, sessionId: string) =>
    fetchJson<SessionRecord>(baseUrl, `/api/sessions/${sessionId}/replay`, {
      method: "POST",
    }),
  addTurn: (baseUrl: string, sessionId: string, speaker: string, text: string) =>
    fetchJson<SessionRecord>(baseUrl, `/api/sessions/${sessionId}/turns`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ speaker, text, start_ms: 0, end_ms: 2500 }),
    }),
  uploadEvidenceUri: async (
    baseUrl: string,
    sessionId: string,
    uri: string,
    fileName = "field_capture.jpg",
    mimeType = "image/jpeg"
  ): Promise<SessionRecord> => {
    const fd = new FormData();
    fd.append("file", {
      uri,
      name: fileName,
      type: mimeType,
    } as unknown as Blob);
    const resp = await fetch(
      `${baseUrl.replace(/\/$/, "")}/api/sessions/${sessionId}/evidence/upload`,
      {
        method: "POST",
        body: fd,
      }
    );
    if (!resp.ok) throw new Error(await resp.text());
    return (await resp.json()) as SessionRecord;
  },
  runSampleVlm: (baseUrl: string, sessionId: string) =>
    fetchJson<SessionRecord>(baseUrl, `/api/sessions/${sessionId}/evidence/sample`, {
      method: "POST",
    }),
  synthesizeAccessibility: (baseUrl: string, sessionId: string) =>
    fetchJson<AccessibleSummary>(baseUrl, `/api/sessions/${sessionId}/accessibility`, {
      method: "POST",
    }),
  fetchTtsPayload: async (
    baseUrl: string,
    sessionId: string,
    text = ""
  ): Promise<TtsPayload> => {
    const resp = await fetch(`${baseUrl.replace(/\/$/, "")}/api/sessions/${sessionId}/tts`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text }),
    });
    if (!resp.ok) {
      throw new Error(`HTTP ${resp.status}: ${await resp.text()}`);
    }
    const contentType = resp.headers.get("content-type") || "";
    if (contentType.includes("audio/wav")) {
      return {
        mode: "audio_wav",
        language: "ur",
        text,
        roman_urdu: "",
      };
    }
    return (await resp.json()) as TtsPayload;
  },
  askQa: (baseUrl: string, sessionId: string, question: string) =>
    fetchJson<GroundedQaResponse>(baseUrl, `/api/sessions/${sessionId}/qa`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ question }),
    }),
  getEvents: (baseUrl: string, sessionId: string, afterSeq = 0) =>
    fetchJson<AuditEvent[]>(baseUrl, `/api/sessions/${sessionId}/events?after_seq=${afterSeq}`),
  verifyAudit: (baseUrl: string, sessionId: string) =>
    fetchJson<AuditVerifyResult>(baseUrl, `/api/sessions/${sessionId}/audit/verify`),
};
