"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import Link from "next/link";
import {
  AlertOctagon,
  AlertTriangle,
  ArrowLeft,
  ArrowLeftRight,
  BookOpen,
  Captions,
  Check,
  CheckCircle2,
  Download,
  ExternalLink,
  FileSearch,
  FileUp,
  Lock,
  Mic,
  MicOff,
  Play,
  QrCode,
  ScanEye,
  Send,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  UserCheck,
} from "lucide-react";
import { PictorialCardPanel } from "@/components/pictorial-card";
import { QrBadge } from "@/components/qr-badge";
import { api, wsBaseUrl } from "@/lib/api";
import { PcmAudioStreamer } from "@/lib/audio-streamer";
import { resolvePortalConfig, type PortalThemeConfig } from "@/lib/portal-themes";
import type {
  AuditEvent,
  AuditVerifyResult,
  BrandConfig,
  IndustryPack,
  ReadyzStatus,
  SessionRecord,
  VerificationAlert,
} from "@/lib/types";

function isContradictionAlert(alert: VerificationAlert): boolean {
  const diff = alert.field_diff || {};
  return (
    alert.rule_code.startsWith("SPOKEN_VS_DOC_") ||
    ("spoken" in diff && "document" in diff)
  );
}

function formatFieldKey(key: string): string {
  return key
    .replace(/_/g, " ")
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function formatReadableValue(val: unknown): string {
  if (val === null || val === undefined || val === "") return "Not listed";
  if (Array.isArray(val)) {
    const items = val.map((item) => formatReadableValue(item)).filter(Boolean);
    return items.length > 0 ? items.join(", ") : "None";
  }
  if (typeof val === "boolean") {
    return val ? "Yes" : "No";
  }
  if (typeof val === "object") {
    const pairs = Object.entries(val as Record<string, unknown>)
      .filter(([, v]) => v !== null && v !== undefined && v !== "")
      .map(([k, v]) => `${formatFieldKey(k)}: ${formatReadableValue(v)}`);
    return pairs.length > 0 ? pairs.join(", ") : "Not listed";
  }
  return String(val);
}

function formatDecisionLabel(raw: string): string {
  const normalized = raw.toLowerCase();
  if (normalized === "approved_override") return "Approved & Proceeded";
  if (normalized === "confirmed_veto") return "Kept Blocked";
  if (normalized === "clarification_requested") return "Asked for Clarification";
  return formatFieldKey(raw);
}

function formatHumanMicStatus(raw: string): { tone: "ok" | "warn" | "error"; text: string } {
  const lower = raw.toLowerCase();
  if (lower.startsWith("error:") || lower.startsWith("closed:")) {
    return {
      tone: "error",
      text: "Microphone stopped. You can tap Speak Live again or type what was said below.",
    };
  }
  if (lower.startsWith("fallback:")) {
    return {
      tone: "warn",
      text: "Live voice transcription is unavailable right now. Please type what was said below.",
    };
  }
  if (lower.startsWith("connected:")) {
    return {
      tone: "ok",
      text: "Listening live: speak clearly in Urdu or English.",
    };
  }
  return {
    tone: "ok",
    text: "Starting microphone...",
  };
}

const isUrdu = (s: string): boolean => /[\u0600-\u06FF]/.test(s);

interface SemanticPalette {
  critBg: string;
  critBorder: string;
  critText: string;
  critBadgeBg: string;
  critBadgeText: string;
  warnBg: string;
  warnBorder: string;
  warnText: string;
  warnBadgeBg: string;
  warnBadgeText: string;
  okBg: string;
  okBorder: string;
  okText: string;
  okBadgeBg: string;
  okBadgeText: string;
  subBg: string;
  inputBg: string;
  s1Bg: string;
  s1Border: string;
  s1Tag: string;
  s2Bg: string;
  s2Border: string;
  s2Tag: string;
}

function getSemanticPalette(theme: PortalThemeConfig): SemanticPalette {
  if (theme.isDarkSurface) {
    return {
      critBg: "#261416",
      critBorder: "#7F1D1D",
      critText: "#FCA5A5",
      critBadgeBg: "#DC2626",
      critBadgeText: "#FFFFFF",
      warnBg: "#241E0F",
      warnBorder: "#854D0E",
      warnText: "#FDE047",
      warnBadgeBg: "#EAB308",
      warnBadgeText: "#121316",
      okBg: "#0F241B",
      okBorder: "#065F46",
      okText: "#6EE7B7",
      okBadgeBg: "#059669",
      okBadgeText: "#FFFFFF",
      subBg: "#181A20",
      inputBg: "#121316",
      s1Bg: "#1A1D24",
      s1Border: "#2E3440",
      s1Tag: "#FDE047",
      s2Bg: "#15171C",
      s2Border: "#2B2F37",
      s2Tag: "#CBD5E1",
    };
  }
  return {
    critBg: "#FEF2F2",
    critBorder: "#FCA5A5",
    critText: "#991B1B",
    critBadgeBg: "#B91C1C",
    critBadgeText: "#FFFFFF",
    warnBg: "#FFFBEB",
    warnBorder: "#FCD34D",
    warnText: "#92400E",
    warnBadgeBg: "#D97706",
    warnBadgeText: "#FFFFFF",
    okBg: "#ECFDF5",
    okBorder: "#6EE7B7",
    okText: "#065F46",
    okBadgeBg: "#047857",
    okBadgeText: "#FFFFFF",
    subBg: theme.colors.canvasBg,
    inputBg: "#FFFFFF",
    s1Bg: theme.colors.accentTint,
    s1Border: theme.colors.border,
    s1Tag: theme.colors.accentTintText,
    s2Bg: theme.colors.canvasBg,
    s2Border: theme.colors.border,
    s2Tag: theme.colors.textSecondary,
  };
}

function LiveMicLevelBar({
  level,
  isDark,
  borderColor,
  textMuted,
}: {
  level: number;
  isDark: boolean;
  borderColor: string;
  textMuted: string;
}) {
  const segments = 12;
  const clamped = Math.max(0, Math.min(1, level));
  const litCount = Math.max(1, Math.round(clamped * segments));

  return (
    <div
      className="rounded-md border px-3 py-2.5"
      style={{
        borderColor,
        backgroundColor: isDark ? "#0D0E11" : "#F8FAFC",
      }}
    >
      <div className="mb-1.5 flex items-center justify-between gap-2 text-xs font-semibold">
        <span className="inline-flex items-center gap-2" style={{ color: textMuted }}>
          <span className="inline-block h-2 w-2 rounded-full bg-[#DC2626]" />
          <span>Microphone active: listening now</span>
        </span>
        <span style={{ color: textMuted }}>{Math.round(clamped * 100)}%</span>
      </div>

      <div
        className="grid grid-cols-12 gap-1"
        role="meter"
        aria-label="Live microphone volume"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(clamped * 100)}
      >
        {Array.from({ length: segments }).map((_, idx) => {
          const isLit = idx < litCount;
          const isPeak = idx >= 10;
          const isMid = idx >= 7 && idx < 10;
          const litColor = isPeak ? "#DC2626" : isMid ? "#EAB308" : "#16A34A";
          const offColor = isDark ? "#1E2128" : "#E2E8F0";
          return (
            <div
              key={idx}
              className="h-3 rounded-[2px] transition-colors duration-75"
              style={{
                backgroundColor: isLit ? litColor : offColor,
                border: `1px solid ${isLit ? litColor : isDark ? "#2B2F37" : "#CBD5E1"}`,
              }}
            />
          );
        })}
      </div>
    </div>
  );
}

export interface SessionWorkspaceProps {
  sessionId: string;
  pack: IndustryPack;
  theme: PortalThemeConfig;
  readyz: ReadyzStatus | null;
  initialSession?: SessionRecord | null;
  initialEvents?: AuditEvent[];
  onSessionUpdated?: (session: SessionRecord) => void;
}

export function SessionWorkspace({
  sessionId,
  pack,
  theme,
  initialSession = null,
  initialEvents = [],
  onSessionUpdated,
}: SessionWorkspaceProps) {
  const [session, setSession] = useState<SessionRecord | null>(initialSession);
  const [events, setEvents] = useState<AuditEvent[]>(initialEvents);
  const [auditVerify, setAuditVerify] = useState<AuditVerifyResult | null>(null);

  const [deafMode, setDeafMode] = useState(false);
  const [showQr, setShowQr] = useState(false);
  const [citizenOrigin, setCitizenOrigin] = useState("");
  const [rightTab, setRightTab] = useState<"card" | "supervisor">("card");

  const [speaker, setSpeaker] = useState("S1");
  const [turnText, setTurnText] = useState("");
  const [partialText, setPartialText] = useState("");
  const [micActive, setMicActive] = useState(false);
  const [micLang, setMicLang] = useState<"ur" | "en">("ur");
  const [micLevel, setMicLevel] = useState(0);
  const [micStatus, setMicStatus] = useState<string | null>(null);
  const [wsConnected, setWsConnected] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [reviewNotes, setReviewNotes] = useState("");
  const [error, setError] = useState<string | null>(null);

  const streamerRef = useRef<PcmAudioStreamer | null>(null);
  const latestSeqRef = useRef<number>(initialSession?.latest_seq ?? 0);
  const onSessionUpdatedRef = useRef(onSessionUpdated);
  onSessionUpdatedRef.current = onSessionUpdated;

  useEffect(() => {
    setAuditVerify(null);
  }, [events.length]);

  const syncSessionAndEvents = useCallback(
    async (knownSession?: SessionRecord) => {
      const [s, evs] = await Promise.all([
        knownSession ? Promise.resolve(knownSession) : api.getSession(sessionId),
        api.getSessionEvents(sessionId, 0),
      ]);
      setSession(s);
      setEvents(evs);
      latestSeqRef.current = Math.max(latestSeqRef.current, s.latest_seq);
      onSessionUpdatedRef.current?.(s);
    },
    [sessionId]
  );

  useEffect(() => {
    if (typeof window !== "undefined") {
      setCitizenOrigin(window.location.origin);
    }
    let active = true;
    Promise.all([api.getSession(sessionId), api.getSessionEvents(sessionId, 0)])
      .then(([s, evs]) => {
        if (!active) return;
        setSession(s);
        setEvents(evs);
        latestSeqRef.current = s.latest_seq;
        onSessionUpdatedRef.current?.(s);
      })
      .catch(() => {
        if (!active) return;
        setError("Could not load this check right now. Please refresh or start a new check.");
      });
    return () => {
      active = false;
    };
  }, [sessionId]);

  // Reconnect-safe live updates WebSocket listener
  useEffect(() => {
    let closed = false;
    let retryMs = 800;
    let ws: WebSocket | null = null;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let refreshTimer: ReturnType<typeof setTimeout> | null = null;

    const scheduleSessionRefresh = () => {
      if (refreshTimer) clearTimeout(refreshTimer);
      refreshTimer = setTimeout(() => {
        refreshTimer = null;
        if (closed) return;
        void api
          .getSession(sessionId)
          .then((fresh) => {
            if (closed) return;
            setSession(fresh);
            onSessionUpdatedRef.current?.(fresh);
          })
          .catch(() => {});
      }, 200);
    };

    const connect = () => {
      if (closed) return;
      const url = `${wsBaseUrl()}/ws/sessions/${sessionId}/events?after_seq=${latestSeqRef.current}`;
      ws = new WebSocket(url);

      ws.onopen = () => {
        setWsConnected(true);
        retryMs = 800;
      };

      ws.onmessage = (msg) => {
        try {
          const ev = JSON.parse(String(msg.data)) as AuditEvent;
          if (ev.event_type === "partial_transcript") {
            const txt = typeof ev.payload?.text === "string" ? ev.payload.text : "";
            setPartialText(txt);
            return;
          }
          if (ev.seq && ev.seq > latestSeqRef.current) {
            latestSeqRef.current = ev.seq;
            if (ev.event_type === "turn_added" || ev.event_type === "transcript_turn") {
              setPartialText("");
            }
            setEvents((prev) =>
              prev.some((x) => x.seq === ev.seq) ? prev : [...prev, ev]
            );
            scheduleSessionRefresh();
          }
        } catch {
          // ignore malformed frames
        }
      };

      ws.onclose = () => {
        setWsConnected(false);
        if (!closed) {
          timer = setTimeout(connect, retryMs);
          retryMs = Math.min(8000, retryMs * 2);
        }
      };
    };

    connect();
    return () => {
      closed = true;
      if (timer) clearTimeout(timer);
      if (refreshTimer) clearTimeout(refreshTimer);
      if (ws) ws.close();
      streamerRef.current?.stop();
    };
  }, [sessionId]);

  const handleToggleMic = async () => {
    if (micActive) {
      streamerRef.current?.stop();
      streamerRef.current = null;
      setMicActive(false);
      setMicLevel(0);
      setPartialText("");
      setMicStatus(null);
      return;
    }
    setError(null);
    setMicStatus("connecting");
    const streamer = new PcmAudioStreamer();
    streamerRef.current = streamer;
    try {
      await streamer.start(
        `${wsBaseUrl()}/ws/sessions/${sessionId}/audio?language=${micLang}`,
        setMicLevel,
        setPartialText,
        (statusMsg) => {
          setMicStatus(statusMsg);
          if (statusMsg.startsWith("error:") || statusMsg.startsWith("closed:")) {
            streamerRef.current = null;
            setMicActive(false);
            setMicLevel(0);
            setPartialText("");
          }
        }
      );
      setMicActive(true);
    } catch {
      const msg =
        "Microphone could not be started. Please check browser mic permission or type what was said below.";
      setError(msg);
      setMicStatus(`error: ${msg}`);
      streamer.stop();
      streamerRef.current = null;
      setMicActive(false);
      setMicLevel(0);
    }
  };

  const handleSendTurn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!turnText.trim()) return;
    setBusyAction("turn");
    setError(null);
    try {
      const updated = await api.addTurn(sessionId, {
        speaker,
        text: turnText.trim(),
        start_ms: (session?.turns.length || 0) * 3500,
        end_ms: (session?.turns.length || 0) * 3500 + 3000,
      });
      setTurnText("");
      await syncSessionAndEvents(updated);
    } catch {
      setError("Could not send that message right now. Please try again.");
    } finally {
      setBusyAction(null);
    }
  };

  const handleUploadEvidence = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusyAction("upload");
    setError(null);
    try {
      const updated = await api.uploadEvidence(sessionId, file);
      await syncSessionAndEvents(updated);
    } catch {
      setError("Could not read that photo or file. Please try another clear image or PDF.");
    } finally {
      setBusyAction(null);
      e.target.value = "";
    }
  };

  const handleRunSampleDocument = async () => {
    setBusyAction("sample_doc");
    setError(null);
    try {
      const updated = await api.runSampleVlm(sessionId);
      await syncSessionAndEvents(updated);
    } catch {
      setError("Could not scan the sample paper right now. Please try again.");
    } finally {
      setBusyAction(null);
    }
  };

  const handleReplay = async () => {
    setBusyAction("replay");
    setError(null);
    try {
      const updated = await api.replayScenario(sessionId);
      await syncSessionAndEvents(updated);
    } catch {
      setError("Could not replay this case right now. Please try again.");
    } finally {
      setBusyAction(null);
    }
  };

  const handleVerifyAudit = async () => {
    setBusyAction("verify");
    setError(null);
    try {
      const res = await api.verifyAudit(sessionId);
      setAuditVerify(res);
    } catch {
      setError("Could not verify record integrity right now. Please try again.");
    } finally {
      setBusyAction(null);
    }
  };

  const handleHumanReview = async (
    decision: "approved_override" | "confirmed_veto" | "clarification_requested"
  ) => {
    setBusyAction("hitl");
    setError(null);
    try {
      const updated = await api.submitHumanReview(
        sessionId,
        decision,
        reviewNotes.trim() || `Supervisor chose: ${formatDecisionLabel(decision)}`
      );
      setReviewNotes("");
      await syncSessionAndEvents(updated);
    } catch {
      setError("Could not save the supervisor decision right now. Please try again.");
    } finally {
      setBusyAction(null);
    }
  };

  const sem = useMemo(() => getSemanticPalette(theme), [theme]);

  const verdict = useMemo(() => {
    const status = session?.status;
    if (status === "hard_veto") {
      return {
        shortLabel: "Action Blocked",
        title: "STOP: Safety Conflict Found",
        sub: "A serious safety issue or mismatch between what was said and written was caught. Do not proceed until resolved.",
        bg: sem.critBg,
        border: sem.critBorder,
        text: sem.critText,
        badgeBg: sem.critBadgeBg,
        badgeText: sem.critBadgeText,
        Icon: AlertOctagon,
      };
    }
    if (status === "requires_human_review" || status === "warning") {
      return {
        shortLabel: "Needs Review",
        title: "Caution: Supervisor Review Needed",
        sub: "Something needs a quick double-check by a supervisor or senior staff member before moving forward.",
        bg: sem.warnBg,
        border: sem.warnBorder,
        text: sem.warnText,
        badgeBg: sem.warnBadgeBg,
        badgeText: sem.warnBadgeText,
        Icon: status === "requires_human_review" ? ShieldAlert : AlertTriangle,
      };
    }
    return {
      shortLabel: "Safe",
      title: "Verified Safe",
      sub: "Everything said out loud and written on paper matches official safety guidelines.",
      bg: sem.okBg,
      border: sem.okBorder,
      text: sem.okText,
      badgeBg: sem.okBadgeBg,
      badgeText: sem.okBadgeText,
      Icon: CheckCircle2,
    };
  }, [session?.status, sem]);

  const primaryBtnStyle: CSSProperties = {
    ["--btn-bg" as string]: theme.colors.accentBg,
    ["--btn-hover" as string]: theme.colors.accentHover,
    backgroundColor: theme.colors.accentBg,
    color: theme.colors.accentText,
  };

  const latestTurn = session?.turns?.length
    ? session.turns[session.turns.length - 1]
    : null;

  const step1Done = (session?.turns.length ?? 0) > 0;
  const step2Done =
    (session?.evidence.length ?? 0) > 0 || (session?.alerts.length ?? 0) > 0;
  const step3Done = Boolean(session?.accessible_summary);

  const humanMicStatus = micStatus ? formatHumanMicStatus(micStatus) : null;

  const getRoleName = (spk: string, fallbackRole?: string): string => {
    if (fallbackRole && fallbackRole.trim()) return fallbackRole.trim();
    const mapped = pack.speaker_roles[spk];
    if (mapped && mapped.trim()) return mapped.trim();
    return spk === "S1" ? "Staff" : "Person";
  };

  return (
    <div className={`space-y-4 ${deafMode ? "pb-32" : ""}`}>
      {/* Top Session Action Bar + 3-Step Visual Progress */}
      <section
        className="rounded-lg border p-4"
        style={{
          backgroundColor: theme.colors.surfaceBg,
          borderColor: theme.colors.border,
        }}
      >
        <div className="flex flex-col justify-between gap-3 lg:flex-row lg:items-center">
          <div className="min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span
                className="inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11px] font-semibold"
                style={
                  wsConnected
                    ? {
                        borderColor: sem.okBorder,
                        backgroundColor: sem.okBg,
                        color: sem.okText,
                      }
                    : {
                        borderColor: theme.colors.border,
                        backgroundColor: sem.subBg,
                        color: theme.colors.textMuted,
                      }
                }
              >
                <span
                  className="h-2 w-2 rounded-full"
                  style={{
                    backgroundColor: wsConnected ? "#16A34A" : "#D97706",
                  }}
                />
                <span>{wsConnected ? "Live" : "Connecting"}</span>
              </span>

              <span
                className="inline-flex items-center gap-1 rounded-md px-2.5 py-0.5 text-[11px] font-bold"
                style={{
                  backgroundColor: verdict.badgeBg,
                  color: verdict.badgeText,
                }}
              >
                <verdict.Icon className="h-3.5 w-3.5" />
                <span>{verdict.shortLabel}</span>
              </span>
            </div>

            <h2
              className="truncate text-lg font-bold tracking-tight"
              style={{ color: theme.colors.textPrimary }}
            >
              {session?.title || theme.workspaceTitle}
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {session && !pack.is_custom && (
              <button
                type="button"
                disabled={Boolean(busyAction)}
                onClick={handleReplay}
                className="btn-tactile inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-md bg-[var(--btn-bg)] px-3 py-1.5 text-xs font-bold hover:bg-[var(--btn-hover)] disabled:opacity-50 sm:min-h-[36px]"
                style={primaryBtnStyle}
              >
                <Play className="h-3.5 w-3.5" />
                <span>{busyAction === "replay" ? "Replaying..." : "Replay Case"}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setDeafMode((v) => !v)}
              aria-pressed={deafMode}
              className="btn-tactile inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-semibold sm:min-h-[36px]"
              style={
                deafMode
                  ? {
                      borderColor: theme.colors.accentBg,
                      backgroundColor: theme.colors.accentTint,
                      color: theme.colors.accentTintText,
                    }
                  : {
                      borderColor: theme.colors.border,
                      backgroundColor: sem.subBg,
                      color: theme.colors.textPrimary,
                    }
              }
            >
              <Captions className="h-3.5 w-3.5" />
              <span>Large Captions</span>
            </button>

            <button
              type="button"
              onClick={() => setShowQr((v) => !v)}
              aria-expanded={showQr}
              className="btn-tactile inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-semibold sm:min-h-[36px]"
              style={
                showQr
                  ? {
                      borderColor: theme.colors.accentBg,
                      backgroundColor: theme.colors.accentTint,
                      color: theme.colors.accentTintText,
                    }
                  : {
                      borderColor: theme.colors.border,
                      backgroundColor: sem.subBg,
                      color: theme.colors.textPrimary,
                    }
              }
            >
              <QrCode className="h-3.5 w-3.5" />
              <span>Show QR Code</span>
            </button>

            <a
              href={api.dossierPdfUrl(sessionId)}
              target="_blank"
              rel="noopener noreferrer"
              download
              className="btn-tactile inline-flex min-h-[40px] items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-semibold sm:min-h-[36px]"
              style={{
                borderColor: theme.colors.border,
                backgroundColor: sem.subBg,
                color: theme.colors.textPrimary,
              }}
            >
              <Download className="h-3.5 w-3.5" />
              <span>Download Receipt (PDF)</span>
            </a>
          </div>
        </div>

        {/* Simple 3-Step Visual Progress Bar */}
        <ol
          aria-label="Check progress"
          className="mt-3 grid grid-cols-1 gap-2 border-t pt-3 sm:grid-cols-3"
          style={{ borderColor: theme.colors.border }}
        >
          {[
            { num: "1", label: "1. Conversation", done: step1Done, active: !step1Done },
            {
              num: "2",
              label: "2. Paper Check & Safety Alerts",
              done: step2Done,
              active: step1Done && !step2Done,
            },
            {
              num: "3",
              label: "3. Urdu Citizen Card & Receipt",
              done: step3Done,
              active: step2Done && !step3Done,
            },
          ].map((step) => (
            <li
              key={step.num}
              className="flex items-center gap-2 rounded-md border px-3 py-2 text-xs font-semibold"
              style={
                step.done
                  ? {
                      borderColor: sem.okBorder,
                      backgroundColor: sem.okBg,
                      color: sem.okText,
                    }
                  : step.active
                    ? {
                        borderColor: theme.colors.accentBg,
                        backgroundColor: theme.colors.accentTint,
                        color: theme.colors.accentTintText,
                      }
                    : {
                        borderColor: theme.colors.border,
                        backgroundColor: sem.subBg,
                        color: theme.colors.textMuted,
                      }
              }
            >
              <span
                className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold"
                style={
                  step.done
                    ? { backgroundColor: sem.okBadgeBg, color: sem.okBadgeText }
                    : step.active
                      ? { backgroundColor: theme.colors.accentBg, color: theme.colors.accentText }
                      : {
                          backgroundColor: theme.colors.border,
                          color: theme.colors.textSecondary,
                        }
                }
              >
                {step.done ? <Check className="h-3 w-3" /> : step.num}
              </span>
              <span className="truncate">{step.label}</span>
            </li>
          ))}
        </ol>

        {/* Inline Shareable QR Code */}
        {showQr && citizenOrigin && (
          <div
            className="mt-3 flex flex-wrap items-center justify-between gap-4 rounded-md border p-3.5 text-xs"
            style={{
              borderColor: theme.colors.border,
              backgroundColor: sem.subBg,
            }}
          >
            <div className="flex flex-wrap items-center gap-4">
              <QrBadge url={`${citizenOrigin}/card/${sessionId}`} size={96} />
              <div className="space-y-1">
                <p className="text-sm font-bold" style={{ color: theme.colors.textPrimary }}>
                  Share Urdu Safety Card on Any Phone
                </p>
                <p style={{ color: theme.colors.textSecondary }}>
                  Scan this QR code with a phone camera to view simple picture steps, play Urdu
                  voice instructions, and ask follow-up questions.
                </p>
                <Link
                  href={`/card/${sessionId}`}
                  className="inline-flex min-h-[36px] items-center gap-1.5 font-semibold hover:underline"
                  style={{ color: theme.colors.accentTintText }}
                >
                  <span>Open Phone Card</span>
                  <ExternalLink className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>
          </div>
        )}

        {error && (
          <div
            className="mt-3 rounded-md border px-3 py-2 text-xs font-medium"
            role="alert"
            style={{
              borderColor: sem.critBorder,
              backgroundColor: sem.critBg,
              color: sem.critText,
            }}
          >
            {error}
          </div>
        )}
      </section>

      {/* Clean 2-Column Workspace */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        {/* LEFT COLUMN (6 cols): Live Conversation + Check Paper / Photo */}
        <div className="space-y-4 xl:col-span-6">
          {/* 1. Live Conversation Box */}
          <section
            className="flex flex-col space-y-3 rounded-lg border p-4"
            style={{
              backgroundColor: theme.colors.surfaceBg,
              borderColor: theme.colors.border,
            }}
          >
            <div
              className="flex flex-wrap items-center justify-between gap-2 border-b pb-3"
              style={{ borderColor: theme.colors.border }}
            >
              <div>
                <h3
                  className="text-sm font-bold"
                  style={{ color: theme.colors.textPrimary }}
                >
                  Live Conversation
                </h3>
                <p className="text-xs" style={{ color: theme.colors.textMuted }}>
                  Speak in Urdu or English, or type what was said below.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div
                  className="inline-flex rounded-md border p-0.5 text-xs font-semibold"
                  role="group"
                  aria-label="Live microphone language"
                  style={{
                    borderColor: theme.colors.border,
                    backgroundColor: sem.subBg,
                  }}
                >
                  {(["ur", "en"] as const).map((langOption) => {
                    const selected = micLang === langOption;
                    return (
                      <button
                        key={langOption}
                        type="button"
                        disabled={micActive}
                        aria-pressed={selected}
                        onClick={() => setMicLang(langOption)}
                        className="min-h-[34px] cursor-pointer rounded px-2.5 py-1 transition disabled:cursor-not-allowed disabled:opacity-60"
                        style={
                          selected
                            ? {
                                backgroundColor: theme.colors.accentBg,
                                color: theme.colors.accentText,
                              }
                            : {
                                color: theme.colors.textSecondary,
                              }
                        }
                      >
                        {langOption === "ur" ? "Urdu" : "English"}
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={handleToggleMic}
                  className="btn-tactile inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-md bg-[var(--btn-bg)] px-4 py-2 text-xs font-bold hover:bg-[var(--btn-hover)]"
                  style={
                    micActive
                      ? { backgroundColor: "#DC2626", color: "#FFFFFF" }
                      : primaryBtnStyle
                  }
                >
                  {micActive ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                  <span>
                    {micActive
                      ? "Stop Speaking"
                      : micLang === "en"
                        ? "Speak Live (English)"
                        : "Speak Live (Urdu)"}
                  </span>
                </button>
              </div>
            </div>

            {/* Clean Audio Level Bar (shown while speaking live) */}
            {micActive && (
              <LiveMicLevelBar
                level={micLevel}
                isDark={theme.isDarkSurface}
                borderColor={theme.colors.border}
                textMuted={theme.colors.textMuted}
              />
            )}

            {/* Friendly Mic Status / Error Alert */}
            {humanMicStatus && (
              <div
                role="status"
                className="flex items-center justify-between gap-2 rounded-md border px-3 py-2 text-xs font-medium"
                style={
                  humanMicStatus.tone === "error"
                    ? {
                        borderColor: sem.critBorder,
                        backgroundColor: sem.critBg,
                        color: sem.critText,
                      }
                    : humanMicStatus.tone === "warn"
                      ? {
                          borderColor: sem.warnBorder,
                          backgroundColor: sem.warnBg,
                          color: sem.warnText,
                        }
                      : {
                          borderColor: sem.okBorder,
                          backgroundColor: sem.okBg,
                          color: sem.okText,
                        }
                }
              >
                <span>{humanMicStatus.text}</span>
                {!micActive && (
                  <button
                    type="button"
                    onClick={() => setMicStatus(null)}
                    className="shrink-0 cursor-pointer text-xs font-bold underline"
                  >
                    Dismiss
                  </button>
                )}
              </div>
            )}

            {micActive && partialText && (
              <div
                className={`rounded-md border px-3 py-2 text-sm ${
                  isUrdu(partialText) ? "font-urdu text-right leading-[1.9]" : "text-left italic"
                }`}
                dir={isUrdu(partialText) ? "rtl" : "ltr"}
                lang={isUrdu(partialText) ? "ur" : undefined}
                style={{
                  borderColor: theme.colors.accentBg,
                  backgroundColor: theme.colors.accentTint,
                  color: theme.colors.accentTintText,
                }}
              >
                {partialText}
              </div>
            )}

            {/* Chat Bubbles */}
            <div className="max-h-[380px] space-y-2.5 overflow-y-auto pr-1">
              {!session?.turns.length ? (
                <div
                  className="rounded-md border border-dashed p-5 text-center text-xs"
                  style={{
                    borderColor: theme.colors.border,
                    color: theme.colors.textMuted,
                  }}
                >
                  No messages yet. Tap <strong>Speak Live (Urdu / EN)</strong> above or type what
                  was said below.
                </div>
              ) : (
                session.turns.map((turn) => {
                  const isS1 = turn.speaker === "S1";
                  const speakerName = getRoleName(turn.speaker, turn.role_label);
                  return (
                    <div
                      key={turn.turn_id}
                      className="rounded-md border p-3"
                      style={{
                        backgroundColor: isS1 ? sem.s1Bg : sem.s2Bg,
                        borderColor: isS1 ? sem.s1Border : sem.s2Border,
                      }}
                    >
                      <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span
                          className="font-bold"
                          style={{ color: isS1 ? sem.s1Tag : sem.s2Tag }}
                        >
                          {speakerName}
                        </span>
                        {turn.pii_masked_count > 0 && (
                          <span
                            className="rounded px-2 py-0.5 text-[10px] font-bold"
                            style={{
                              backgroundColor: sem.warnBadgeBg,
                              color: sem.warnBadgeText,
                            }}
                          >
                            Private info hidden
                          </span>
                        )}
                      </div>

                      <p
                        className={`${
                          deafMode
                            ? "text-base font-semibold leading-relaxed"
                            : "text-sm leading-relaxed"
                        } ${
                          isUrdu(turn.redacted_text)
                            ? "font-urdu text-right leading-[1.9]"
                            : "text-left"
                        }`}
                        dir={isUrdu(turn.redacted_text) ? "rtl" : "ltr"}
                        lang={isUrdu(turn.redacted_text) ? "ur" : undefined}
                        style={{ color: theme.colors.textPrimary }}
                      >
                        {turn.redacted_text}
                      </p>

                      {turn.translated_en && (
                        <p
                          className="mt-2 border-t pt-1.5 text-xs"
                          style={{
                            borderColor: theme.colors.border,
                            color: theme.colors.textSecondary,
                          }}
                        >
                          <strong style={{ color: theme.colors.accentTintText }}>English:</strong>{" "}
                          {turn.translated_en}
                        </p>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            {/* Simple Input Box */}
            <form
              onSubmit={handleSendTurn}
              className="space-y-2 border-t pt-3"
              style={{ borderColor: theme.colors.border }}
            >
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs font-semibold" style={{ color: theme.colors.textMuted }}>
                  Speaking as:
                </span>
                {(["S1", "S2"] as const).map((spk) => {
                  const active = speaker === spk;
                  const roleLabel = getRoleName(spk);
                  return (
                    <button
                      key={spk}
                      type="button"
                      onClick={() => setSpeaker(spk)}
                      className="btn-tactile min-h-[40px] cursor-pointer rounded-md border px-3 py-1 text-xs font-semibold sm:min-h-[34px]"
                      style={
                        active
                          ? {
                              borderColor: theme.colors.accentBg,
                              backgroundColor: theme.colors.accentBg,
                              color: theme.colors.accentText,
                            }
                          : {
                              borderColor: theme.colors.border,
                              backgroundColor: sem.subBg,
                              color: theme.colors.textSecondary,
                            }
                      }
                    >
                      {roleLabel}
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-2">
                <label htmlFor={`turn-input-${sessionId}`} className="sr-only">
                  Type what was said
                </label>
                <input
                  id={`turn-input-${sessionId}`}
                  type="text"
                  value={turnText}
                  onChange={(e) => setTurnText(e.target.value)}
                  placeholder="Type what was said..."
                  className="min-h-[42px] min-w-0 flex-1 rounded-md border px-3 py-2 text-sm focus:outline-none"
                  style={{
                    borderColor: theme.colors.border,
                    backgroundColor: sem.inputBg,
                    color: theme.colors.textPrimary,
                  }}
                />
                <button
                  type="submit"
                  disabled={busyAction === "turn"}
                  className="btn-tactile inline-flex min-h-[42px] cursor-pointer items-center gap-1.5 rounded-md bg-[var(--btn-bg)] px-4 py-2 text-xs font-bold hover:bg-[var(--btn-hover)] disabled:opacity-50"
                  style={primaryBtnStyle}
                >
                  <Send className="h-3.5 w-3.5" />
                  <span>{busyAction === "turn" ? "Sending..." : "Send"}</span>
                </button>
              </div>
            </form>
          </section>

          {/* 2. Check Paper / Photo Box */}
          <section
            className="space-y-3 rounded-lg border p-4"
            style={{
              backgroundColor: theme.colors.surfaceBg,
              borderColor: theme.colors.border,
            }}
          >
            <div
              className="flex flex-wrap items-center justify-between gap-2 border-b pb-3"
              style={{ borderColor: theme.colors.border }}
            >
              <div>
                <h3
                  className="flex items-center gap-1.5 text-sm font-bold"
                  style={{ color: theme.colors.textPrimary }}
                >
                  <FileSearch className="h-4 w-4" style={{ color: theme.colors.accentBg }} />
                  <span>Check Paper or Photo</span>
                </h3>
                <p className="text-xs" style={{ color: theme.colors.textMuted }}>
                  Upload a slip, prescription, bill, or notice to compare it against what was said.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <label
                  className="btn-tactile inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-semibold sm:min-h-[36px]"
                  style={{
                    borderColor: theme.colors.border,
                    backgroundColor: sem.subBg,
                    color: theme.colors.textPrimary,
                  }}
                >
                  <FileUp className="h-3.5 w-3.5" style={{ color: theme.colors.accentBg }} />
                  <span>{busyAction === "upload" ? "Reading paper..." : "Upload Photo / Slip"}</span>
                  <input
                    type="file"
                    accept="image/*,.pdf,.txt,.json"
                    onChange={handleUploadEvidence}
                    className="hidden"
                  />
                </label>

                {session && !pack.is_custom && (
                  <button
                    type="button"
                    disabled={Boolean(busyAction)}
                    onClick={handleRunSampleDocument}
                    className="btn-tactile inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-semibold disabled:opacity-50 sm:min-h-[36px]"
                    style={{
                      borderColor: theme.colors.accentBg,
                      backgroundColor: theme.colors.accentTint,
                      color: theme.colors.accentTintText,
                    }}
                  >
                    <ScanEye className="h-3.5 w-3.5" />
                    <span>
                      {busyAction === "sample_doc" ? "Scanning..." : "Scan Sample Document"}
                    </span>
                  </button>
                )}
              </div>
            </div>

            {!session?.evidence.length ? (
              <div
                className="rounded-md border border-dashed p-4 text-center text-xs"
                style={{
                  borderColor: theme.colors.border,
                  color: theme.colors.textMuted,
                }}
              >
                No paper scanned yet. Click <strong>Upload Photo / Slip</strong>
                {!pack.is_custom ? (
                  <>
                    {" "}
                    or <strong>Scan Sample Document</strong>
                  </>
                ) : null}{" "}
                to read key details automatically.
              </div>
            ) : (
              <div className="space-y-3">
                {session.evidence.map((ev) => {
                  const entries = Object.entries(ev.extracted_fields || {}).filter(
                    ([, v]) => v !== null && v !== undefined && v !== ""
                  );
                  return (
                    <div
                      key={ev.evidence_id}
                      className="rounded-md border p-3"
                      style={{
                        borderColor: theme.colors.border,
                        backgroundColor: sem.subBg,
                      }}
                    >
                      <p
                        className="mb-2 text-xs font-bold"
                        style={{ color: theme.colors.textPrimary }}
                      >
                        {ev.title}
                      </p>

                      {entries.length > 0 ? (
                        <div className="flex flex-wrap gap-2">
                          {entries.map(([k, v]) => (
                            <div
                              key={k}
                              className="inline-flex max-w-full flex-wrap items-baseline gap-1.5 rounded-md border px-2.5 py-1.5 text-xs"
                              style={{
                                borderColor: theme.colors.border,
                                backgroundColor: theme.colors.surfaceBg,
                              }}
                            >
                              <span
                                className="font-semibold"
                                style={{ color: theme.colors.textMuted }}
                              >
                                {formatFieldKey(k)}:
                              </span>
                              <span
                                className="break-words font-bold"
                                style={{ color: theme.colors.textPrimary }}
                              >
                                {formatReadableValue(v)}
                              </span>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <p className="text-xs" style={{ color: theme.colors.textSecondary }}>
                          {ev.raw_text || "Paper attached and saved."}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        {/* RIGHT COLUMN (6 cols): Safety Verdict + 2-Tab Switch */}
        <div className="space-y-4 xl:col-span-6">
          {/* 1. Prominent Safety Verdict Card */}
          <section
            className="space-y-3 rounded-lg border p-4"
            style={{
              backgroundColor: theme.colors.surfaceBg,
              borderColor: theme.colors.border,
            }}
          >
            {/* Verdict Banner */}
            <div
              className="rounded-md border p-4"
              style={{
                backgroundColor: verdict.bg,
                borderColor: verdict.border,
              }}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div
                  className="flex items-center gap-2 text-base font-bold"
                  style={{ color: verdict.text }}
                >
                  <verdict.Icon className="h-5 w-5 shrink-0" />
                  <span>{verdict.title}</span>
                </div>
                <span
                  className="rounded-md px-2.5 py-0.5 text-xs font-bold"
                  style={{
                    backgroundColor: verdict.badgeBg,
                    color: verdict.badgeText,
                  }}
                >
                  {session?.alerts.length
                    ? `${session.alerts.length} ${session.alerts.length === 1 ? "issue" : "issues"}`
                    : "All clear"}
                </span>
              </div>
              <p
                className="mt-1.5 text-xs leading-relaxed"
                style={{ color: theme.colors.textSecondary }}
              >
                {verdict.sub}
              </p>
            </div>

            {/* Caught Issues List */}
            {!session?.alerts.length ? (
              <div
                className="flex items-center gap-2 rounded-md border p-3 text-xs font-medium"
                style={{
                  borderColor: sem.okBorder,
                  backgroundColor: sem.okBg,
                  color: sem.okText,
                }}
              >
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>No safety conflicts or mismatches found so far.</span>
              </div>
            ) : (
              <div className="space-y-2.5">
                {session.alerts.map((alert) => {
                  const isCrit = alert.severity === "critical" || alert.hard_veto;
                  const isMismatch = isContradictionAlert(alert);
                  const diff = alert.field_diff || {};
                  const spokenVal = formatReadableValue(diff.spoken);
                  const docVal = formatReadableValue(diff.document);
                  const deltaPct =
                    typeof diff.delta_pct === "number"
                      ? `${Math.round(diff.delta_pct)}% difference`
                      : null;

                  const extraChips = Object.entries(diff).filter(
                    ([k, v]) =>
                      !["spoken", "document", "delta_pct", "field", "rule_code", "tier"].includes(
                        k
                      ) &&
                      v !== null &&
                      v !== undefined &&
                      v !== ""
                  );

                  return (
                    <div
                      key={alert.alert_id}
                      className="space-y-2.5 rounded-md border p-3.5"
                      style={{
                        borderColor: isCrit ? sem.critBorder : sem.warnBorder,
                        backgroundColor: isCrit ? sem.critBg : sem.warnBg,
                      }}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <span
                          className="inline-flex items-center gap-1.5 text-sm font-bold"
                          style={{ color: isCrit ? sem.critText : sem.warnText }}
                        >
                          {isCrit ? (
                            <AlertOctagon className="h-4 w-4 shrink-0" />
                          ) : (
                            <AlertTriangle className="h-4 w-4 shrink-0" />
                          )}
                          <span>{alert.title}</span>
                        </span>

                        <span
                          className="shrink-0 rounded px-2 py-0.5 text-[10px] font-bold"
                          style={{
                            backgroundColor: isCrit ? sem.critBadgeBg : sem.warnBadgeBg,
                            color: isCrit ? sem.critBadgeText : sem.warnBadgeText,
                          }}
                        >
                          {alert.hard_veto ? "Blocked" : isCrit ? "High Risk" : "Caution"}
                        </span>
                      </div>

                      <p
                        className="text-xs leading-relaxed"
                        style={{ color: theme.colors.textPrimary }}
                      >
                        {alert.detail}
                      </p>

                      {/* Side-by-Side Comparison when Spoken vs Written Mismatch */}
                      {isMismatch && (
                        <div
                          className="space-y-2 rounded-md border p-2.5"
                          style={{
                            borderColor: theme.colors.border,
                            backgroundColor: theme.colors.surfaceBg,
                          }}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                            <span
                              className="inline-flex items-center gap-1.5 font-bold"
                              style={{ color: theme.colors.textPrimary }}
                            >
                              <ArrowLeftRight className="h-3.5 w-3.5" />
                              <span>
                                {diff.field
                                  ? `${formatFieldKey(String(diff.field))} Mismatch`
                                  : "Spoken vs Written Mismatch"}
                              </span>
                            </span>
                            {deltaPct && (
                              <span
                                className="rounded px-2 py-0.5 text-[10px] font-bold"
                                style={{
                                  backgroundColor: sem.critBadgeBg,
                                  color: sem.critBadgeText,
                                }}
                              >
                                {deltaPct}
                              </span>
                            )}
                          </div>

                          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                            <div
                              className="rounded-md border px-3 py-2"
                              style={{
                                borderColor: sem.warnBorder,
                                backgroundColor: sem.warnBg,
                              }}
                            >
                              <p
                                className="text-[11px] font-semibold"
                                style={{ color: theme.colors.textMuted }}
                              >
                                Said Out Loud
                              </p>
                              <p
                                className="mt-0.5 text-sm font-bold"
                                style={{ color: sem.warnText }}
                              >
                                {spokenVal}
                              </p>
                            </div>
                            <div
                              className="rounded-md border px-3 py-2"
                              style={{
                                borderColor: theme.colors.border,
                                backgroundColor: theme.colors.accentTint,
                              }}
                            >
                              <p
                                className="text-[11px] font-semibold"
                                style={{ color: theme.colors.textMuted }}
                              >
                                Written on Paper
                              </p>
                              <p
                                className="mt-0.5 text-sm font-bold"
                                style={{ color: theme.colors.accentTintText }}
                              >
                                {docVal}
                              </p>
                            </div>
                          </div>
                        </div>
                      )}

                      {alert.follow_up_ur && (
                        <p
                          className={`font-semibold ${
                            isUrdu(alert.follow_up_ur)
                              ? "font-urdu text-right text-sm leading-[1.9]"
                              : "text-left text-xs"
                          }`}
                          dir={isUrdu(alert.follow_up_ur) ? "rtl" : "ltr"}
                          lang={isUrdu(alert.follow_up_ur) ? "ur" : undefined}
                          style={{ color: isCrit ? sem.critText : sem.warnText }}
                        >
                          {alert.follow_up_ur}
                        </p>
                      )}

                      {!isMismatch && extraChips.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {extraChips.map(([k, v]) => (
                            <span
                              key={k}
                              className="inline-flex items-center gap-1 rounded border px-2 py-1 text-[11px]"
                              style={{
                                borderColor: theme.colors.border,
                                backgroundColor: theme.colors.surfaceBg,
                                color: theme.colors.textSecondary,
                              }}
                            >
                              <span className="font-medium" style={{ color: theme.colors.textMuted }}>
                                {formatFieldKey(k)}:
                              </span>
                              <span className="font-bold" style={{ color: theme.colors.textPrimary }}>
                                {formatReadableValue(v)}
                              </span>
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* 2. Clean 2-Tab Switch: Urdu Safety Card | Supervisor & Official Rules */}
          <section className="space-y-3">
            <div
              role="tablist"
              aria-label="Safety card and supervisor tools"
              className="grid grid-cols-2 gap-1 rounded-lg border p-1 text-xs"
              style={{
                backgroundColor: theme.colors.surfaceBg,
                borderColor: theme.colors.border,
              }}
            >
              {(
                [
                  { id: "card", label: "Urdu Safety Card" },
                  { id: "supervisor", label: "Supervisor & Official Rules" },
                ] as const
              ).map((tab) => {
                const active = rightTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setRightTab(tab.id)}
                    className="min-h-[40px] cursor-pointer rounded-md px-3 py-1.5 text-center font-bold transition-colors duration-150"
                    style={
                      active
                        ? {
                            backgroundColor: theme.colors.accentBg,
                            color: theme.colors.accentText,
                          }
                        : {
                            backgroundColor: "transparent",
                            color: theme.colors.textSecondary,
                          }
                    }
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            {/* TAB 1: Urdu Safety Card (Default) */}
            {rightTab === "card" && (
              <div className="space-y-3">
                <PictorialCardPanel
                  sessionId={sessionId}
                  summary={session?.accessible_summary}
                  daylight={!theme.isDarkSurface}
                  onRefreshSummary={async () => {
                    const summary = await api.synthesizeAccessibility(sessionId);
                    setSession((prev) => {
                      const next = prev ? { ...prev, accessible_summary: summary } : prev;
                      if (next) onSessionUpdatedRef.current?.(next);
                      return next;
                    });
                  }}
                />

                <Link
                  href={`/card/${sessionId}`}
                  className="btn-tactile flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-[var(--btn-bg)] px-4 py-2.5 text-sm font-bold hover:bg-[var(--btn-hover)]"
                  style={primaryBtnStyle}
                >
                  <Smartphone className="h-4 w-4" />
                  <span>Open Phone Card</span>
                  <ExternalLink className="h-4 w-4" />
                </Link>
              </div>
            )}

            {/* TAB 2: Supervisor & Official Rules */}
            {rightTab === "supervisor" && (
              <div
                className="space-y-5 rounded-lg border p-4"
                style={{
                  backgroundColor: theme.colors.surfaceBg,
                  borderColor: theme.colors.border,
                }}
              >
                {/* Official Guidelines Referenced */}
                <div className="space-y-2.5">
                  <h4
                    className="flex items-center gap-1.5 text-sm font-bold"
                    style={{ color: theme.colors.textPrimary }}
                  >
                    <BookOpen className="h-4 w-4" style={{ color: theme.colors.accentBg }} />
                    <span>Official Guidelines Referenced</span>
                  </h4>

                  {!session?.rag_citations.length ? (
                    <p
                      className="rounded-md border border-dashed p-3 text-xs"
                      style={{
                        borderColor: theme.colors.border,
                        color: theme.colors.textMuted,
                      }}
                    >
                      Relevant official guidelines will appear here once a conversation or paper is
                      checked.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {session.rag_citations.map((cit) => (
                        <div
                          key={cit.chunk_id}
                          className="rounded-md border p-3 text-xs"
                          style={{
                            borderColor: theme.colors.border,
                            backgroundColor: sem.subBg,
                          }}
                        >
                          <p
                            className="font-bold"
                            style={{ color: theme.colors.textPrimary }}
                          >
                            {cit.section || cit.title}
                          </p>
                          {cit.title && cit.section && cit.title !== cit.section && (
                            <p
                              className="mt-0.5 text-[11px] font-medium"
                              style={{ color: theme.colors.textMuted }}
                            >
                              {cit.title}
                            </p>
                          )}
                          <p
                            className="mt-1.5 text-xs leading-relaxed"
                            style={{ color: theme.colors.textSecondary }}
                          >
                            {cit.excerpt}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Supervisor Decision */}
                <div
                  className="space-y-2.5 border-t pt-4"
                  style={{ borderColor: theme.colors.border }}
                >
                  <h4
                    className="flex items-center gap-1.5 text-sm font-bold"
                    style={{ color: theme.colors.textPrimary }}
                  >
                    <UserCheck className="h-4 w-4" style={{ color: theme.colors.accentBg }} />
                    <span>Supervisor Decision</span>
                  </h4>

                  <label htmlFor={`supervisor-note-${sessionId}`} className="sr-only">
                    Optional supervisor note
                  </label>
                  <input
                    id={`supervisor-note-${sessionId}`}
                    type="text"
                    value={reviewNotes}
                    onChange={(e) => setReviewNotes(e.target.value)}
                    placeholder="Add an optional note for the official record..."
                    className="min-h-[42px] w-full rounded-md border px-3 py-2 text-xs focus:outline-none"
                    style={{
                      borderColor: theme.colors.border,
                      backgroundColor: sem.inputBg,
                      color: theme.colors.textPrimary,
                    }}
                  />

                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <button
                      type="button"
                      disabled={busyAction === "hitl"}
                      onClick={() => handleHumanReview("approved_override")}
                      className="btn-tactile min-h-[42px] cursor-pointer rounded-md border px-3 py-2 text-xs font-bold disabled:opacity-50"
                      style={{
                        borderColor: sem.okBorder,
                        backgroundColor: sem.okBg,
                        color: sem.okText,
                      }}
                    >
                      Approve &amp; Proceed
                    </button>
                    <button
                      type="button"
                      disabled={busyAction === "hitl"}
                      onClick={() => handleHumanReview("confirmed_veto")}
                      className="btn-tactile min-h-[42px] cursor-pointer rounded-md border px-3 py-2 text-xs font-bold disabled:opacity-50"
                      style={{
                        borderColor: sem.critBorder,
                        backgroundColor: sem.critBg,
                        color: sem.critText,
                      }}
                    >
                      Keep Blocked
                    </button>
                  </div>

                  {session && session.human_decisions.length > 0 && (
                    <div className="space-y-1.5 pt-1">
                      {session.human_decisions.slice(-3).map((dec, idx) => (
                        <div
                          key={idx}
                          className="rounded-md border px-3 py-2 text-xs"
                          style={{
                            borderColor: theme.colors.border,
                            backgroundColor: sem.subBg,
                            color: theme.colors.textSecondary,
                          }}
                        >
                          <span
                            className="font-bold"
                            style={{ color: theme.colors.textPrimary }}
                          >
                            {formatDecisionLabel(String(dec.decision || "Recorded"))}
                          </span>
                          {dec.notes ? <span>: {String(dec.notes)}</span> : null}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Receipt Authenticity Check */}
                <div
                  className="space-y-2.5 border-t pt-4"
                  style={{ borderColor: theme.colors.border }}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h4
                        className="flex items-center gap-1.5 text-sm font-bold"
                        style={{ color: theme.colors.textPrimary }}
                      >
                        <Lock className="h-4 w-4" style={{ color: theme.colors.accentBg }} />
                        <span>Receipt Authenticity Check</span>
                      </h4>
                      <p className="text-xs" style={{ color: theme.colors.textMuted }}>
                        Confirm that this safety record has not been altered since it was saved.
                      </p>
                    </div>

                    <button
                      type="button"
                      disabled={Boolean(busyAction)}
                      onClick={handleVerifyAudit}
                      className="btn-tactile inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-md bg-[var(--btn-bg)] px-3.5 py-2 text-xs font-bold hover:bg-[var(--btn-hover)] disabled:opacity-50"
                      style={primaryBtnStyle}
                    >
                      <ShieldCheck className="h-4 w-4" />
                      <span>
                        {busyAction === "verify" ? "Checking..." : "Verify Record Integrity"}
                      </span>
                    </button>
                  </div>

                  {auditVerify && (
                    <div
                      className="rounded-md border px-3.5 py-2.5 text-xs font-semibold"
                      style={
                        auditVerify.valid
                          ? {
                              borderColor: sem.okBorder,
                              backgroundColor: sem.okBg,
                              color: sem.okText,
                            }
                          : {
                              borderColor: sem.critBorder,
                              backgroundColor: sem.critBg,
                              color: sem.critText,
                            }
                      }
                    >
                      {auditVerify.valid
                        ? `Verified: Record has not been altered (${auditVerify.event_count} ${
                            auditVerify.event_count === 1 ? "entry" : "entries"
                          })`
                        : "Warning: This record could not be verified as unchanged."}
                    </div>
                  )}
                </div>
              </div>
            )}
          </section>
        </div>
      </div>

      {/* High-Contrast Sticky Bottom Bilingual Large Captions Bar */}
      {deafMode && (
        <aside
          aria-live="polite"
          aria-label="Live large captions"
          className="fixed inset-x-0 bottom-0 z-30 border-t border-[#27272A] bg-[#09090B] px-4 py-3 text-[#FFFFFF]"
        >
          <div className="mx-auto max-w-6xl space-y-1.5">
            <div className="flex items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center gap-1 rounded-sm bg-[#FDE047] px-2 py-0.5 text-[11px] font-bold text-[#09090B]">
                  <Captions className="h-3.5 w-3.5" />
                  <span>Large Captions</span>
                </span>
                {micActive && partialText ? (
                  <span className="font-semibold text-[#FDE047]">Listening Live</span>
                ) : latestTurn ? (
                  <span className="font-semibold text-[#D4D4D8]">
                    {getRoleName(latestTurn.speaker, latestTurn.role_label)}
                  </span>
                ) : (
                  <span className="text-[#A1A1AA]">Ready</span>
                )}
              </div>
              <button
                type="button"
                onClick={() => setDeafMode(false)}
                className="btn-tactile min-h-[36px] cursor-pointer rounded-md border border-[#3F3F46] bg-[#18181B] px-3 py-1 text-xs font-semibold text-[#F4F4F5] hover:bg-[#27272A]"
              >
                Hide Captions
              </button>
            </div>

            {micActive && partialText ? (
              <p
                className={`text-lg font-bold sm:text-xl ${
                  isUrdu(partialText)
                    ? "font-urdu text-right leading-[1.9]"
                    : "text-left leading-snug"
                }`}
                dir={isUrdu(partialText) ? "rtl" : "ltr"}
                lang={isUrdu(partialText) ? "ur" : undefined}
              >
                {partialText}
              </p>
            ) : latestTurn ? (
              <div className="space-y-1">
                <p
                  className={`text-lg font-bold sm:text-xl ${
                    isUrdu(latestTurn.redacted_text)
                      ? "font-urdu text-right leading-[1.9]"
                      : "text-left leading-snug"
                  }`}
                  dir={isUrdu(latestTurn.redacted_text) ? "rtl" : "ltr"}
                  lang={isUrdu(latestTurn.redacted_text) ? "ur" : undefined}
                >
                  {latestTurn.redacted_text}
                </p>
                {latestTurn.translated_en && (
                  <p className="text-sm font-medium text-[#FDE047] sm:text-base">
                    English: {latestTurn.translated_en}
                  </p>
                )}
              </div>
            ) : (
              <p className="text-sm text-[#D4D4D8]">
                Waiting for speech or typed messages...
              </p>
            )}
          </div>
        </aside>
      )}
    </div>
  );
}

/**
 * Standalone direct-route workspace for `/session/[id]`, dynamically styled with
 * `resolvePortalConfig(pack)` and linking back to `/portal/${pack.pack_id}`.
 */
export function SessionConsole({ sessionId }: { sessionId: string }) {
  const [brand, setBrand] = useState<BrandConfig | null>(null);
  const [readyz, setReadyz] = useState<ReadyzStatus | null>(null);
  const [session, setSession] = useState<SessionRecord | null>(null);
  const [pack, setPack] = useState<IndustryPack | null>(null);
  const [events, setEvents] = useState<AuditEvent[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    Promise.all([
      api.getBrand(),
      api.getReadyz(),
      api.getSession(sessionId),
      api.getSessionEvents(sessionId, 0),
    ])
      .then(async ([b, r, s, evs]) => {
        if (!active) return;
        setBrand(b);
        setReadyz(r);
        setSession(s);
        setEvents(evs);
        const p = await api.getPack(s.pack_id);
        if (!active) return;
        setPack(p);
      })
      .catch(() => {
        if (!active) return;
        setError("We could not open this safety check. It may have been removed or is unavailable.");
      });
    return () => {
      active = false;
    };
  }, [sessionId]);

  const theme = useMemo(() => (pack ? resolvePortalConfig(pack) : null), [pack]);

  useEffect(() => {
    if (!theme) return;
    document.documentElement.setAttribute(
      "data-theme",
      theme.isDarkSurface ? "dark" : "light"
    );
  }, [theme]);

  if (error) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#FAFAFA] p-6 text-slate-900">
        <div className="w-full max-w-md space-y-3 rounded-lg border border-slate-300 bg-white p-6">
          <h1 className="text-lg font-bold text-red-700">Check Unavailable</h1>
          <p className="text-sm text-slate-600">{error}</p>
          <div className="flex items-center gap-2 pt-2">
            <Link
              href="/"
              className="btn-tactile inline-flex min-h-[40px] items-center rounded-md bg-slate-900 px-4 py-2 text-xs font-semibold text-white"
            >
              Go Home
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (!pack || !theme || !session) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#FAFAFA] p-6 text-slate-700">
        <div className="w-full max-w-sm rounded-lg border border-slate-200 bg-white p-5 text-center text-sm font-semibold">
          Opening your safety check...
        </div>
      </div>
    );
  }

  const primaryBtnStyle: CSSProperties = {
    ["--btn-bg" as string]: theme.colors.accentBg,
    ["--btn-hover" as string]: theme.colors.accentHover,
    backgroundColor: theme.colors.accentBg,
    color: theme.colors.accentText,
  };

  return (
    <div
      data-theme={theme.isDarkSurface ? "dark" : "light"}
      className="min-h-screen transition-colors duration-150"
      style={{
        backgroundColor: theme.colors.canvasBg,
        color: theme.colors.textPrimary,
      }}
    >
      {/* Clean Masthead Bar (sticky on desktop, static on mobile) */}
      <header
        className="z-40 border-b md:sticky md:top-0"
        style={{
          backgroundColor: theme.colors.surfaceBg,
          borderColor: theme.colors.border,
        }}
      >
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
          <div className="flex flex-wrap items-center gap-3">
            <Link
              href={`/portal/${pack.pack_id}`}
              className="btn-tactile inline-flex min-h-[40px] items-center gap-1.5 rounded-md bg-[var(--btn-bg)] px-3 py-1.5 text-xs font-bold hover:bg-[var(--btn-hover)] sm:min-h-[36px]"
              style={primaryBtnStyle}
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>{theme.portalTitle}</span>
            </Link>

            <span
              className="font-urdu text-xs font-bold leading-[1.9]"
              dir="rtl"
              lang="ur"
              style={{ color: theme.colors.accentTintText }}
            >
              {theme.urduTitle}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span
              className="inline-flex items-baseline gap-x-2.5 font-bold"
              style={{ color: theme.colors.textPrimary }}
            >
              <span>{brand?.name || "Sanad"}</span>
              <span
                className="font-urdu font-semibold leading-[1.9]"
                dir="rtl"
                lang="ur"
                style={{ color: theme.colors.accentTintText }}
              >
                {brand?.urdu_name || "سند"}
              </span>
            </span>

            <nav aria-label="Main navigation" className="flex items-center gap-1.5">
              <Link
                href="/"
                className="btn-tactile inline-flex min-h-[40px] items-center rounded-md border px-3 py-1 text-xs font-semibold hover:underline sm:min-h-[34px]"
                style={{
                  borderColor: theme.colors.border,
                  backgroundColor: theme.colors.canvasBg,
                  color: theme.colors.textSecondary,
                }}
              >
                Home
              </Link>
              <Link
                href="/studio"
                className="btn-tactile inline-flex min-h-[40px] items-center rounded-md border px-3 py-1 text-xs font-semibold hover:underline sm:min-h-[34px]"
                style={{
                  borderColor: theme.colors.border,
                  backgroundColor: theme.colors.canvasBg,
                  color: theme.colors.textSecondary,
                }}
              >
                Add Sector
              </Link>
            </nav>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1440px] px-4 py-5 sm:px-6">
        <SessionWorkspace
          key={sessionId}
          sessionId={sessionId}
          pack={pack}
          theme={theme}
          readyz={readyz}
          initialSession={session}
          initialEvents={events}
          onSessionUpdated={setSession}
        />
      </main>
    </div>
  );
}
