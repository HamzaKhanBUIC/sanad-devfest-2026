"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertOctagon,
  AlertTriangle,
  ArrowLeft,
  Banknote,
  Captions,
  CheckCircle2,
  ExternalLink,
  FileCheck,
  Loader2,
  Mic,
  MicOff,
  Moon,
  PhoneCall,
  Pill,
  Share2,
  ShieldAlert,
  ShieldCheck,
  Sun,
  Type,
  Utensils,
  Volume2,
  Wrench,
} from "lucide-react";
import { API_BASE, api, wsBaseUrl } from "@/lib/api";
import type {
  BrandConfig,
  GroundedQaResponse,
  SessionRecord,
} from "@/lib/types";

function CitizenIcon({ name, className }: { name: string; className?: string }) {
  switch (name) {
    case "sun":
      return <Sun className={className} />;
    case "moon":
      return <Moon className={className} />;
    case "utensils":
      return <Utensils className={className} />;
    case "pill":
      return <Pill className={className} />;
    case "shield-alert":
      return <ShieldAlert className={className} />;
    case "banknote":
      return <Banknote className={className} />;
    case "wrench":
      return <Wrench className={className} />;
    case "file-check":
      return <FileCheck className={className} />;
    case "alert-triangle":
      return <AlertTriangle className={className} />;
    default:
      return <CheckCircle2 className={className} />;
  }
}

function getFriendlyCardLabel(packId?: string): string {
  if (!packId) return "Safety Card";
  if (packId.includes("health")) return "Clinic Card";
  if (packId.includes("bank")) return "Banking Card";
  if (packId.includes("field")) return "Safety Card";
  if (packId.includes("legal")) return "Civic Card";
  if (packId.includes("agri")) return "Mandi Card";
  if (packId.includes("telecom")) return "Telecom Card";
  return "Safety Card";
}

function getCitizenQaPlaceholder(packId?: string): string {
  if (!packId) return "e.g. Kya yeh policy ya charge verify ho chuka hai?";
  if (packId.includes("health")) {
    return "e.g. Kya main yeh dawai khali pait loon ya khane ke baad?";
  }
  if (packId.includes("bank")) {
    return "e.g. Kya processing fee, OTP safety ya 14-day cooling-off right policy mein hai?";
  }
  if (packId.includes("field")) {
    return "e.g. Kya LOTO isolation, oil temp aur solar breaker safety clear hai?";
  }
  if (packId.includes("legal")) {
    return "e.g. Kya NEPRA detection bill ya security deposit notice qanooni hai?";
  }
  return "e.g. Kya yeh policy shart, charge ya rate verify ho chuka hai?";
}

function EqualizerBars({
  active,
  tone = "ink",
}: {
  active: boolean;
  tone?: "ink" | "light" | "crimson" | "amber" | "emerald";
}) {
  const barColor =
    tone === "light"
      ? "bg-white"
      : tone === "crimson"
        ? "bg-[#B91C1C]"
        : tone === "amber"
          ? "bg-[#B45309]"
          : tone === "emerald"
            ? "bg-[#047857]"
            : "bg-[#09090B]";
  const heights = [8, 16, 11, 18, 9];

  return (
    <span className="inline-flex h-5 items-end gap-0.5" aria-hidden="true">
      {heights.map((px, i) => (
        <span
          key={i}
          className={`w-1 rounded-xs transition-all duration-150 ${barColor} ${
            active ? "animate-eq-bar" : "opacity-35"
          }`}
          style={{
            height: active ? `${px}px` : "5px",
            animationDelay: active ? `${i * 100}ms` : undefined,
          }}
        />
      ))}
    </span>
  );
}

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

export function CitizenPortal({ sessionId }: { sessionId: string }) {
  const [brand, setBrand] = useState<BrandConfig | null>(null);
  const [session, setSession] = useState<SessionRecord | null>(null);
  const [speaking, setSpeaking] = useState(false);
  const [listening, setListening] = useState(false);
  const [showCaptions, setShowCaptions] = useState(false);
  const [largeText, setLargeText] = useState(false);
  const [sharedCopied, setSharedCopied] = useState(false);
  const [question, setQuestion] = useState("");
  const [asking, setAsking] = useState(false);
  const [qa, setQa] = useState<GroundedQaResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [b, s] = await Promise.all([api.getBrand(), api.getSession(sessionId)]);
    setBrand(b);
    if (!s.accessible_summary && s.turns.length > 0) {
      const sum = await api.synthesizeAccessibility(sessionId);
      setSession({ ...s, accessible_summary: sum });
    } else {
      setSession(s);
    }
  }, [sessionId]);

  useEffect(() => {
    load().catch((err) => setError(err instanceof Error ? err.message : "Could not load card"));
  }, [load]);

  // Live WS sync so mobile/citizen portal stays updated if doctor/officer resolves HITL
  useEffect(() => {
    let closed = false;
    const ws = new WebSocket(`${wsBaseUrl()}/ws/sessions/${sessionId}/events?after_seq=0`);
    ws.onmessage = () => {
      if (!closed) {
        void api.getSession(sessionId).then(setSession).catch(() => {});
      }
    };
    return () => {
      closed = true;
      ws.close();
    };
  }, [sessionId]);

  const speakUrdu = async (customText?: string) => {
    setSpeaking(true);
    try {
      const resp = await fetch(`${API_BASE}/api/sessions/${sessionId}/tts`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: customText || "" }),
      });
      const contentType = resp.headers.get("content-type") || "";
      if (contentType.includes("audio/wav")) {
        const blob = await resp.blob();
        const url = URL.createObjectURL(blob);
        const audio = new Audio(url);
        audio.onended = () => {
          URL.revokeObjectURL(url);
          setSpeaking(false);
        };
        await audio.play();
        return;
      }
      const data = (await resp.json()) as { text?: string; roman_urdu?: string };
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance(data.text || data.roman_urdu || "");
        utter.lang = "ur-PK";
        utter.rate = 0.92;
        utter.onend = () => setSpeaking(false);
        utter.onerror = () => setSpeaking(false);
        window.speechSynthesis.speak(utter);
        return;
      }
    } catch {
      // ignore
    }
    setSpeaking(false);
  };

  const askAndSpeak = async (q: string) => {
    if (!q.trim()) return;
    setAsking(true);
    try {
      const res = await api.askQa(sessionId, q.trim());
      setQa(res);
      await speakUrdu(res.answer_ur || res.answer_roman_ur);
    } finally {
      setAsking(false);
    }
  };

  const handleVoiceQuestion = () => {
    if (typeof window === "undefined") return;
    const w = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionInstance;
      webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
    };
    const Rec = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!Rec) {
      setError("Voice input is unavailable in this browser. Type your question below.");
      return;
    }
    const rec = new Rec();
    rec.lang = "ur-PK";
    rec.interimResults = false;
    setListening(true);
    rec.onresult = (ev) => {
      const spoken = ev.results?.[0]?.[0]?.transcript || "";
      setQuestion(spoken);
      setListening(false);
      if (spoken) void askAndSpeak(spoken);
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    rec.start();
  };

  const summary = session?.accessible_summary;
  const isVeto = Boolean(session?.hard_veto_active || session?.status === "hard_veto");
  const isWarning =
    !isVeto &&
    Boolean(
      session?.requires_human_review ||
        session?.status === "warning" ||
        session?.status === "requires_human_review"
    );

  const portalHref = session?.pack_id ? `/portal/${session.pack_id}` : "/";

  const handleShareCaregiver = async () => {
    if (!summary) return;
    const esc = summary.escalation;
    const msgLines = [
      `${brand?.name || "Sanad"} Verified Citizen Card`,
      isVeto
        ? "STATUS: SAFETY ALERT, STOP & VERIFY"
        : isWarning
          ? "STATUS: CAUTION, REVIEW REQUIRED"
          : "STATUS: VERIFIED SAFE",
      "",
      summary.urdu_script,
      summary.roman_urdu,
      ...(esc ? ["", `Help: ${esc.authority} (${esc.helpline})`] : []),
      ...(typeof window !== "undefined" ? ["", window.location.href] : []),
    ];
    const textPayload = msgLines.join("\n");
    try {
      if (typeof navigator !== "undefined" && navigator.clipboard) {
        await navigator.clipboard.writeText(textPayload);
      }
    } catch {
      // ignore clipboard errors in restricted environments
    }
    setSharedCopied(true);
    setTimeout(() => setSharedCopied(false), 3000);
    if (typeof window !== "undefined") {
      window.open(
        `https://wa.me/?text=${encodeURIComponent(textPayload)}`,
        "_blank",
        "noopener,noreferrer"
      );
    }
  };

  return (
    <div className="min-h-screen bg-[#FAFAFA] text-[#09090B]">
      {/* Institutional High-Contrast Top Bar */}
      <header className="z-30 border-b border-[#E4E4E7] bg-[#FFFFFF] px-4 py-3 md:sticky md:top-0">
        <div className="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href={portalHref}
              className="btn-tactile inline-flex min-h-[40px] items-center gap-1.5 rounded-md border border-[#D4D4D8] bg-[#FFFFFF] px-3 py-1.5 text-xs font-semibold text-[#09090B] hover:bg-[#F4F4F5]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>{session?.pack_id ? "Back to Portal" : "Home"}</span>
            </Link>
            <Link
              href={`/session/${sessionId}`}
              className="btn-tactile inline-flex min-h-[40px] items-center gap-1.5 rounded-md border border-[#E4E4E7] bg-[#FAFAFA] px-2.5 py-1.5 text-xs font-medium text-[#3F3F46] hover:bg-[#F4F4F5] hover:text-[#09090B]"
            >
              <span>View Full Details</span>
            </Link>
            <div className="ml-1 flex items-center gap-2">
              <span className="text-sm font-bold text-[#09090B]">
                {brand?.name || "Sanad"} Verified Citizen Receipt ({getFriendlyCardLabel(session?.pack_id)})
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setLargeText((v) => !v)}
              aria-pressed={largeText}
              className={`btn-tactile flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-semibold ${
                largeText
                  ? "border-[#09090B] bg-[#09090B] text-[#FFFFFF]"
                  : "border-[#D4D4D8] bg-[#FFFFFF] text-[#09090B] hover:bg-[#F4F4F5]"
              }`}
            >
              <Type className="h-3.5 w-3.5 shrink-0" />
              <span className="inline-flex items-center gap-1">
                <bdi dir="rtl" lang="ur" className="font-urdu leading-[1.9]">
                  بڑا فونٹ
                </bdi>
                <span aria-hidden="true">/</span>
                <bdi dir="ltr">Large Text</bdi>
              </span>
            </button>
            <button
              type="button"
              onClick={() => setShowCaptions((v) => !v)}
              aria-pressed={showCaptions}
              className={`btn-tactile flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-semibold ${
                showCaptions
                  ? "border-[#1D4ED8] bg-[#EFF6FF] text-[#1E3A8A]"
                  : "border-[#D4D4D8] bg-[#FFFFFF] text-[#09090B] hover:bg-[#F4F4F5]"
              }`}
            >
              <Captions className="h-3.5 w-3.5" />
              <span>Deaf Captions</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-3xl space-y-5 px-4 py-6 sm:py-8">
        <div className="rounded-md border border-[#E4E4E7] bg-[#FFFFFF] px-4 py-2.5 text-xs font-medium text-[#3F3F46]">
          Issued free by your service counter. No sign-in required.
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-lg border border-[#DC2626] bg-[#FEF2F2] p-4 text-sm font-semibold text-[#991B1B]"
          >
            {error}
          </div>
        )}

        {/* Institutional Verdict Shield Header */}
        <section
          className={`rounded-lg border bg-[#FFFFFF] p-5 sm:p-6 ${
            isVeto
              ? "border-[#DC2626] border-t-4 border-t-[#DC2626]"
              : isWarning
                ? "border-[#D97706] border-t-4 border-t-[#D97706]"
                : "border-[#059669] border-t-4 border-t-[#059669]"
          }`}
        >
          <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
            <div className="flex items-start gap-4">
              <div
                className={`flex h-16 w-16 shrink-0 flex-col items-center justify-center rounded-lg border ${
                  isVeto
                    ? "border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C]"
                    : isWarning
                      ? "border-[#FDE68A] bg-[#FFFBEB] text-[#B45309]"
                      : "border-[#A7F3D0] bg-[#ECFDF5] text-[#047857]"
                }`}
              >
                {isVeto || isWarning ? (
                  <ShieldAlert className="h-8 w-8" />
                ) : (
                  <CheckCircle2 className="h-8 w-8" />
                )}
                {(speaking || listening) && (
                  <div className="mt-1">
                    <EqualizerBars
                      active
                      tone={isVeto ? "crimson" : isWarning ? "amber" : "emerald"}
                    />
                  </div>
                )}
              </div>

              <div className="space-y-1.5">
                <span
                  className={`inline-flex items-center gap-1.5 rounded-sm px-2.5 py-0.5 text-[11px] font-bold tracking-wide uppercase ${
                    isVeto
                      ? "bg-[#B91C1C] text-white"
                      : isWarning
                        ? "bg-[#B45309] text-white"
                        : "bg-[#065F46] text-white"
                  }`}
                >
                  {isVeto ? (
                    <>
                      <AlertOctagon className="h-3.5 w-3.5" />
                      <span>STOP &amp; VERIFY</span>
                    </>
                  ) : isWarning ? (
                    <>
                      <AlertTriangle className="h-3.5 w-3.5" />
                      <span>CAUTION, REVIEW REQUIRED</span>
                    </>
                  ) : (
                    <>
                      <ShieldCheck className="h-3.5 w-3.5" />
                      <span>VERIFIED SAFE</span>
                    </>
                  )}
                </span>

                <h1
                  className={`font-bold tracking-tight text-[#09090B] ${
                    largeText ? "text-2xl sm:text-3xl" : "text-xl sm:text-2xl"
                  }`}
                >
                  {isVeto
                    ? "Action Blocked: Safety Conflict Found"
                    : isWarning
                      ? "Caution: Officer or Supervisor Review Pending"
                      : "Verified Guidance Ready for You"}
                </h1>
                <p
                  className={`font-urdu font-bold leading-[1.9] ${
                    isVeto
                      ? "text-[#991B1B]"
                      : isWarning
                        ? "text-[#92400E]"
                        : "text-[#065F46]"
                  } ${largeText ? "text-xl" : "text-base"}`}
                  dir="rtl"
                  lang="ur"
                >
                  {isVeto
                    ? "رک جائیں، کسی بھی عمل، استعمال یا دستخط سے پہلے تصدیق کریں"
                    : isWarning
                      ? "احتیاط، متعلقہ افسر یا سپروائزر سے تصدیق کروائیں"
                      : "تصدیق مکمل اور محفوظ، آسان اردو ہدایات"}
                </p>
              </div>
            </div>

            {(speaking || listening) && (
              <div className="inline-flex items-center gap-2 rounded-md border border-[#D4D4D8] bg-[#FAFAFA] px-3 py-2 text-xs font-semibold text-[#09090B]">
                <EqualizerBars active tone={listening ? "ink" : "emerald"} />
                <span>{listening ? "Listening..." : "Speaking Urdu..."}</span>
              </div>
            )}
          </div>

          {summary && (
            <div className="mt-5 rounded-md border border-[#E4E4E7] bg-[#FAFAFA] p-4 sm:p-5">
              <p
                className={`font-urdu text-right font-bold leading-[1.9] text-[#09090B] ${
                  largeText ? "text-3xl" : "text-2xl"
                }`}
                dir="rtl"
                lang="ur"
              >
                {summary.urdu_script}
              </p>
              <p
                className={`mt-2.5 font-semibold text-[#18181B] ${
                  largeText ? "text-lg leading-relaxed" : "text-base"
                }`}
              >
                {summary.roman_urdu}
              </p>
              <p
                className={`mt-1.5 text-[#52525B] ${
                  largeText ? "text-base leading-relaxed" : "text-sm"
                }`}
              >
                {summary.english_summary}
              </p>
            </div>
          )}
        </section>

        {/* Giant 1-Tap Play Urdu Audio + Caregiver Share Row */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <button
            type="button"
            onClick={() => void speakUrdu()}
            aria-label="Play Urdu Audio"
            className="btn-tactile flex min-h-[72px] w-full cursor-pointer items-center justify-center gap-3 rounded-lg border border-[#09090B] bg-[#09090B] px-5 py-3.5 text-white hover:bg-[#18181B] sm:col-span-2"
          >
            {speaking ? (
              <>
                <Loader2 className="h-6 w-6 shrink-0 animate-spin" />
                <EqualizerBars active tone="light" />
              </>
            ) : (
              <Volume2 className="h-6 w-6 shrink-0" />
            )}
            <div className="text-left sm:text-center">
              <span className={`block font-bold ${largeText ? "text-2xl" : "text-xl"}`}>
                {speaking ? (
                  <bdi dir="rtl" lang="ur" className="font-urdu leading-[1.9]">
                    اردو آواز چل رہی ہے...
                  </bdi>
                ) : (
                  <span className="inline-flex flex-wrap items-center justify-center gap-x-2">
                    <bdi dir="rtl" lang="ur" className="font-urdu leading-[1.9]">
                      اردو میں ہدایات سنیں
                    </bdi>
                    <span aria-hidden="true" className="opacity-70">
                      /
                    </span>
                    <bdi dir="ltr" className="text-base sm:text-lg">
                      Listen in Urdu
                    </bdi>
                  </span>
                )}
              </span>
              <span className="block text-xs font-semibold uppercase tracking-wider text-[#D4D4D8]">
                {speaking ? "Playing Urdu Audio..." : "Play Urdu Audio"}
              </span>
            </div>
          </button>

          <button
            type="button"
            disabled={!summary}
            onClick={() => void handleShareCaregiver()}
            className="btn-tactile flex min-h-[72px] cursor-pointer items-center justify-center gap-2 rounded-lg border border-[#065F46] bg-[#ECFDF5] px-4 py-3.5 text-sm font-bold text-[#065F46] hover:bg-[#D1FAE5] disabled:opacity-50"
          >
            <Share2 className="h-5 w-5 shrink-0" />
            <span
              className={`inline-flex flex-wrap items-center justify-center gap-x-1.5 ${
                largeText ? "text-lg" : "text-base"
              }`}
            >
              {sharedCopied ? (
                <>
                  <bdi dir="rtl" lang="ur" className="font-urdu leading-[1.9]">
                    کاپی ہو گیا
                  </bdi>
                  <span aria-hidden="true">/</span>
                  <bdi dir="ltr" className="text-sm font-bold">
                    Copied
                  </bdi>
                </>
              ) : (
                <>
                  <bdi dir="rtl" lang="ur" className="font-urdu leading-[1.9]">
                    گھر والوں کو بھیجیں
                  </bdi>
                  <span aria-hidden="true">/</span>
                  <bdi dir="ltr" className="text-sm font-bold">
                    Share
                  </bdi>
                </>
              )}
            </span>
          </button>
        </div>

        {/* Official Pakistan Escalation Card */}
        {summary?.escalation && (
          <section className="space-y-3 rounded-lg border border-[#E4E4E7] bg-[#FFFFFF] p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="font-mono-tabular text-[11px] font-semibold uppercase tracking-wider text-[#52525B]">
                  Official Citizen Support &amp; Helpline
                </p>
                <h2
                  className={`font-bold text-[#09090B] ${
                    largeText ? "text-xl" : "text-lg"
                  }`}
                >
                  {summary.escalation.authority}
                </h2>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {summary.escalation.helpline && (
                  <a
                    href={`tel:${summary.escalation.helpline.split("/")[0].trim()}`}
                    className="btn-tactile inline-flex min-h-[44px] items-center gap-1.5 rounded-md bg-[#065F46] px-4 py-2 text-xs font-bold text-white hover:bg-[#047857]"
                  >
                    <PhoneCall className="h-4 w-4" />
                    <span>Call {summary.escalation.helpline}</span>
                  </a>
                )}
                {summary.escalation.portal_url && (
                  <a
                    href={summary.escalation.portal_url}
                    target="_blank"
                    rel="noreferrer"
                    className="btn-tactile inline-flex min-h-[44px] items-center gap-1.5 rounded-md border border-[#D4D4D8] bg-[#FAFAFA] px-3.5 py-2 text-xs font-semibold text-[#09090B] hover:bg-[#F4F4F5]"
                  >
                    <ExternalLink className="h-4 w-4" />
                    <span>Official Portal</span>
                  </a>
                )}
              </div>
            </div>
            <ul
              className="space-y-2 rounded-md border border-[#E4E4E7] bg-[#FAFAFA] p-4 text-right"
              dir="rtl"
            >
              {summary.escalation.steps_ur.map((stepUr, idx) => (
                <li
                  key={idx}
                  className={`font-urdu font-bold leading-[1.9] text-[#09090B] ${
                    largeText ? "text-xl" : "text-base"
                  }`}
                  lang="ur"
                >
                  • {stepUr}
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* Pictorial Action Tiles */}
        <section className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
          {(summary?.cards || []).map((card, i) => {
            const theme =
              card.severity === "critical"
                ? {
                    card: "border-[#FECACA] bg-[#FFFFFF]",
                    iconWrap: "bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]",
                    urText: "text-[#991B1B]",
                    badge: "bg-[#FEF2F2] text-[#991B1B] border-[#FECACA]",
                    badgeLabel: "CRITICAL",
                  }
                : card.severity === "warning"
                  ? {
                      card: "border-[#FDE68A] bg-[#FFFFFF]",
                      iconWrap: "bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]",
                      urText: "text-[#92400E]",
                      badge: "bg-[#FFFBEB] text-[#92400E] border-[#FDE68A]",
                      badgeLabel: "CAUTION",
                    }
                  : {
                      card: "border-[#A7F3D0] bg-[#FFFFFF]",
                      iconWrap: "bg-[#ECFDF5] text-[#047857] border-[#A7F3D0]",
                      urText: "text-[#065F46]",
                      badge: "bg-[#ECFDF5] text-[#065F46] border-[#A7F3D0]",
                      badgeLabel: "SAFE",
                    };
            return (
              <div
                key={`${card.label_en}-${i}`}
                className={`flex items-start gap-3.5 rounded-lg border p-4 ${theme.card}`}
              >
                <div
                  className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-md border ${theme.iconWrap}`}
                >
                  <CitizenIcon name={card.icon} className="h-6 w-6" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <p
                      className={`font-bold text-[#09090B] ${
                        largeText ? "text-base" : "text-sm"
                      }`}
                    >
                      {card.label_en}
                    </p>
                    <span
                      className={`rounded-sm border px-1.5 py-0.5 text-[10px] font-bold ${theme.badge}`}
                    >
                      {theme.badgeLabel}
                    </span>
                  </div>
                  <p
                    className={`font-urdu mt-0.5 text-right font-bold leading-[1.9] ${theme.urText} ${
                      largeText ? "text-2xl" : "text-lg"
                    }`}
                    dir="rtl"
                    lang="ur"
                  >
                    {card.label_ur}
                  </p>
                  <p
                    className={`mt-1.5 leading-relaxed text-[#3F3F46] ${
                      largeText ? "text-base" : "text-xs"
                    }`}
                  >
                    {card.detail}
                  </p>
                </div>
              </div>
            );
          })}
        </section>

        {/* Deaf Live Captions Drawer */}
        {showCaptions && session && (
          <section className="space-y-3 rounded-lg border border-[#1D4ED8] bg-[#FFFFFF] p-5">
            <h2 className="font-mono-tabular text-xs font-bold uppercase tracking-wider text-[#1E3A8A]">
              Live Bilingual Deaf Captions
            </h2>
            {session.turns.map((t) => (
              <div
                key={t.turn_id}
                className="rounded-md border border-[#E4E4E7] bg-[#FAFAFA] p-3.5"
              >
                <p className="font-mono-tabular text-xs font-bold text-[#1E3A8A]">
                  {t.role_label ? `${t.speaker} (${t.role_label})` : t.speaker}
                </p>
                <p
                  className={`mt-1 font-semibold text-[#09090B] ${
                    largeText ? "text-lg" : "text-base"
                  }`}
                >
                  {t.redacted_text}
                </p>
                {t.translated_en && (
                  <p
                    className={`mt-1 text-[#52525B] ${
                      largeText ? "text-sm" : "text-xs"
                    }`}
                  >
                    {t.translated_en}
                  </p>
                )}
              </div>
            ))}
          </section>
        )}

        {/* Push-to-Talk & Text Grounded Urdu Q&A */}
        <section className="space-y-3 rounded-lg border border-[#E4E4E7] bg-[#FFFFFF] p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2
                className={`font-bold text-[#09090B] ${
                  largeText ? "text-lg" : "text-base"
                }`}
              >
                Ask a Question (Urdu or English)
              </h2>
              <p className="text-xs text-[#52525B]">
                Answers are checked against your conversation and official guidelines.
              </p>
            </div>
            <button
              type="button"
              onClick={handleVoiceQuestion}
              className={`btn-tactile flex min-h-[44px] cursor-pointer items-center gap-2 rounded-md px-4 py-2 text-xs font-bold ${
                listening
                  ? "bg-[#B91C1C] text-white"
                  : "bg-[#1E3A8A] text-white hover:bg-[#1D4ED8]"
              }`}
            >
              {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
              <span>{listening ? "Listening Urdu..." : "Tap to Speak"}</span>
              {listening && <EqualizerBars active tone="light" />}
            </button>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void askAndSpeak(question);
            }}
            className="flex gap-2"
          >
            <input
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder={getCitizenQaPlaceholder(session?.pack_id)}
              className={`min-h-[44px] min-w-0 flex-1 rounded-md border border-[#D4D4D8] bg-[#FFFFFF] px-3.5 text-[#09090B] placeholder:text-[#71717A] focus:border-[#09090B] focus:outline-none ${
                largeText ? "text-base" : "text-sm"
              }`}
            />
            <button
              type="submit"
              disabled={asking}
              className="btn-tactile min-h-[44px] cursor-pointer rounded-md bg-[#09090B] px-5 text-sm font-semibold text-white hover:bg-[#27272A] disabled:opacity-50"
            >
              {asking ? "..." : "Ask"}
            </button>
          </form>

          {qa && (
            <div className="rounded-md border border-[#E4E4E7] bg-[#FAFAFA] p-4">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <span
                  className={`rounded-sm border px-2 py-0.5 text-[11px] font-bold ${
                    qa.grounded
                      ? "border-[#A7F3D0] bg-[#ECFDF5] text-[#065F46]"
                      : "border-[#FECACA] bg-[#FEF2F2] text-[#991B1B]"
                  }`}
                >
                  {qa.grounded
                    ? "Verified Answer: Based on official guidelines"
                    : "Needs Officer / Doctor Review"}
                </span>
              </div>
              <p
                className={`font-urdu text-right font-bold leading-[1.9] text-[#09090B] ${
                  largeText ? "text-2xl" : "text-lg"
                }`}
                dir="rtl"
                lang="ur"
              >
                {qa.answer_ur}
              </p>
              <p
                className={`mt-1.5 font-semibold text-[#18181B] ${
                  largeText ? "text-base" : "text-sm"
                }`}
              >
                {qa.answer_roman_ur}
              </p>
              <p
                className={`mt-1 text-[#52525B] ${
                  largeText ? "text-sm" : "text-xs"
                }`}
              >
                {qa.answer_en}
              </p>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
