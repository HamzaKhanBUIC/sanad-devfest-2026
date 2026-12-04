"use client";

import { useState } from "react";
import {
  AlertTriangle,
  Banknote,
  CheckCircle2,
  FileCheck,
  Loader2,
  MessageSquare,
  Moon,
  Pill,
  RefreshCw,
  ShieldAlert,
  Sun,
  Utensils,
  Volume2,
  Wrench,
} from "lucide-react";
import { API_BASE, api } from "@/lib/api";
import type { AccessibleSummary, GroundedQaResponse } from "@/lib/types";

function CardIcon({ name, className }: { name: string; className?: string }) {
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

function AudioEqualizerBars({ dark }: { dark: boolean }) {
  const color = dark ? "bg-[#09090B]" : "bg-white";
  return (
    <span className="inline-flex h-3.5 items-end gap-0.5" aria-hidden="true">
      {[8, 14, 10, 14, 7].map((px, i) => (
        <span
          key={i}
          className={`animate-eq-bar w-0.5 rounded-xs ${color}`}
          style={{ height: `${px}px`, animationDelay: `${i * 110}ms` }}
        />
      ))}
    </span>
  );
}

interface PictorialCardPanelProps {
  sessionId: string;
  summary: AccessibleSummary | null | undefined;
  daylight: boolean;
  onRefreshSummary: () => Promise<void>;
}

export function PictorialCardPanel({
  sessionId,
  summary,
  daylight,
  onRefreshSummary,
}: PictorialCardPanelProps) {
  const [speaking, setSpeaking] = useState(false);
  const [question, setQuestion] = useState("");
  const [asking, setAsking] = useState(false);
  const [qaResult, setQaResult] = useState<GroundedQaResponse | null>(null);
  const [generating, setGenerating] = useState(false);

  // Light portals pass daylight=true; dark industrial SCADA (field-ops) passes daylight=false
  const isDark = !daylight;

  const handlePlayUrduVoice = async () => {
    setSpeaking(true);
    try {
      const resp = await fetch(`${API_BASE}/api/sessions/${sessionId}/tts`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: "" }),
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
      // Fallback handled cleanly
    }
    setSpeaking(false);
  };

  const handleGenerate = async () => {
    setGenerating(true);
    try {
      await onRefreshSummary();
    } finally {
      setGenerating(false);
    }
  };

  const handleAsk = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!question.trim()) return;
    setAsking(true);
    try {
      const res = await api.askQa(sessionId, question.trim());
      setQaResult(res);
    } finally {
      setAsking(false);
    }
  };

  const panelClass = isDark
    ? "rounded-lg border border-[#2A2F3A] bg-[#161920] p-4 text-[#F4F4F5]"
    : "rounded-lg border border-[#E4E4E7] bg-[#FFFFFF] p-4 text-[#09090B]";

  return (
    <div className="space-y-4">
      <div className={panelClass}>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <p
              className={`font-mono-tabular text-[10px] font-semibold uppercase tracking-wider ${
                isDark ? "text-[#F59E0B]" : "text-[#52525B]"
              }`}
            >
              Citizen Safety Card
            </p>
            <h3
              className={`text-sm font-semibold ${
                isDark ? "text-[#F4F4F5]" : "text-[#09090B]"
              }`}
            >
              Visual Guide &amp; Urdu Audio
            </h3>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleGenerate}
              disabled={generating}
              className={`btn-tactile inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium disabled:opacity-50 sm:min-h-[36px] ${
                isDark
                  ? "border-[#3F3F46] bg-[#111318] text-[#F4F4F5] hover:bg-[#222630]"
                  : "border-[#D4D4D8] bg-[#FAFAFA] text-[#09090B] hover:bg-[#F4F4F5]"
              }`}
            >
              <RefreshCw className={`h-3 w-3 ${generating ? "animate-spin" : ""}`} />
              <span>{generating ? "Updating..." : "Update Card"}</span>
            </button>
            <button
              type="button"
              onClick={handlePlayUrduVoice}
              className={`btn-tactile inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold sm:min-h-[36px] ${
                isDark
                  ? "bg-[#F59E0B] text-[#09090B] hover:bg-[#FBBF24]"
                  : "bg-[#09090B] text-[#FFFFFF] hover:bg-[#27272A]"
              }`}
            >
              {speaking ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <AudioEqualizerBars dark={isDark} />
                </>
              ) : (
                <Volume2 className="h-3.5 w-3.5" />
              )}
              <span>{speaking ? "Speaking..." : "Play Urdu Voice"}</span>
            </button>
          </div>
        </div>

        {!summary ? (
          <div
            className={`rounded-md border border-dashed p-5 text-center text-xs ${
              isDark
                ? "border-[#3F3F46] bg-[#111318] text-[#A1A1AA]"
                : "border-[#D4D4D8] bg-[#FAFAFA] text-[#52525B]"
            }`}
          >
            Click &quot;Update Card&quot; or run a demo case to generate the spoken Urdu safety
            card.
          </div>
        ) : (
          <div className="space-y-3">
            <div
              className={`rounded-md border p-3.5 ${
                isDark
                  ? "border-[#3F3F46] bg-[#111318]"
                  : "border-[#E4E4E7] bg-[#FAFAFA]"
              }`}
            >
              <p
                className={`font-urdu text-right text-base font-bold leading-[1.9] ${
                  isDark ? "text-[#FFFFFF]" : "text-[#09090B]"
                }`}
                dir="rtl"
                lang="ur"
              >
                {summary.urdu_script}
              </p>
              <p
                className={`mt-1.5 text-xs font-semibold ${
                  isDark ? "text-[#FCD34D]" : "text-[#18181B]"
                }`}
              >
                {summary.roman_urdu}
              </p>
              <p
                className={`mt-1 text-xs leading-relaxed ${
                  isDark ? "text-[#D4D4D8]" : "text-[#52525B]"
                }`}
              >
                {summary.english_summary}
              </p>
            </div>

            <div className="grid grid-cols-1 gap-2.5">
              {summary.cards.map((item, idx) => {
                const tileTone =
                  item.severity === "critical"
                    ? isDark
                      ? {
                          box: "border-[#7F1D1D] bg-[#111318]",
                          icon: "bg-[#450A0A] text-[#FCA5A5] border-[#7F1D1D]",
                          ur: "text-[#FCA5A5]",
                        }
                      : {
                          box: "border-[#FECACA] bg-[#FFFFFF]",
                          icon: "bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]",
                          ur: "text-[#991B1B]",
                        }
                    : item.severity === "warning"
                      ? isDark
                        ? {
                            box: "border-[#78350F] bg-[#111318]",
                            icon: "bg-[#451A03] text-[#FCD34D] border-[#78350F]",
                            ur: "text-[#FCD34D]",
                          }
                        : {
                            box: "border-[#FDE68A] bg-[#FFFFFF]",
                            icon: "bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]",
                            ur: "text-[#92400E]",
                          }
                      : isDark
                        ? {
                            box: "border-[#065F46] bg-[#111318]",
                            icon: "bg-[#064E3B] text-[#6EE7B7] border-[#065F46]",
                            ur: "text-[#6EE7B7]",
                          }
                        : {
                            box: "border-[#A7F3D0] bg-[#FFFFFF]",
                            icon: "bg-[#ECFDF5] text-[#047857] border-[#A7F3D0]",
                            ur: "text-[#065F46]",
                          };

                return (
                  <div
                    key={`${item.label_en}-${idx}`}
                    className={`flex items-start gap-3 rounded-md border p-3 ${tileTone.box}`}
                  >
                    <div
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-md border ${tileTone.icon}`}
                    >
                      <CardIcon name={item.icon} className="h-4 w-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p
                        className={`break-words text-xs font-semibold ${
                          isDark ? "text-[#F4F4F5]" : "text-[#09090B]"
                        }`}
                      >
                        {item.label_en}
                      </p>
                      <p
                        className={`font-urdu text-right text-sm font-bold leading-[1.9] ${tileTone.ur}`}
                        dir="rtl"
                        lang="ur"
                      >
                        {item.label_ur}
                      </p>
                      <p
                        className={`mt-1 text-[11px] leading-snug ${
                          isDark ? "text-[#D4D4D8]" : "text-[#52525B]"
                        }`}
                      >
                        {item.detail}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Grounded Urdu / English Q&A */}
      <div className={panelClass}>
        <div className="mb-2.5 flex items-center gap-2">
          <MessageSquare
            className={`h-3.5 w-3.5 ${isDark ? "text-[#F59E0B]" : "text-[#52525B]"}`}
          />
          <h4
            className={`font-mono-tabular text-[11px] font-semibold uppercase tracking-wider ${
              isDark ? "text-[#D4D4D8]" : "text-[#3F3F46]"
            }`}
          >
            Ask a Question (Urdu / English)
          </h4>
        </div>

        <form onSubmit={handleAsk} className="flex gap-2">
          <input
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Ask e.g. Why is Augmentin blocked? / Kya cooling-off right hai?"
            className={`min-h-[40px] min-w-0 flex-1 rounded-md border px-3 py-2 text-xs focus:outline-none sm:min-h-[36px] ${
              isDark
                ? "border-[#3F3F46] bg-[#111318] text-[#F4F4F5] placeholder:text-[#A1A1AA] focus:border-[#F59E0B]"
                : "border-[#D4D4D8] bg-[#FFFFFF] text-[#09090B] placeholder:text-[#71717A] focus:border-[#09090B]"
            }`}
          />
          <button
            type="submit"
            disabled={asking}
            className={`btn-tactile min-h-[40px] shrink-0 cursor-pointer rounded-md px-3.5 py-2 text-xs font-semibold disabled:opacity-50 sm:min-h-[36px] ${
              isDark
                ? "bg-[#F59E0B] text-[#09090B] hover:bg-[#FBBF24]"
                : "bg-[#09090B] text-[#FFFFFF] hover:bg-[#27272A]"
            }`}
          >
            {asking ? "Checking..." : "Ask"}
          </button>
        </form>

        {qaResult && (
          <div
            className={`mt-3 rounded-md border p-3 text-xs ${
              isDark
                ? "border-[#2A2F3A] bg-[#111318] text-[#F4F4F5]"
                : "border-[#E4E4E7] bg-[#FAFAFA] text-[#09090B]"
            }`}
          >
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <span
                className={`rounded-sm border px-2 py-0.5 text-[10px] font-bold ${
                  qaResult.grounded
                    ? isDark
                      ? "border-[#065F46] bg-[#064E3B] text-[#6EE7B7]"
                      : "border-[#A7F3D0] bg-[#ECFDF5] text-[#065F46]"
                    : isDark
                      ? "border-[#7F1D1D] bg-[#450A0A] text-[#FCA5A5]"
                      : "border-[#FECACA] bg-[#FEF2F2] text-[#991B1B]"
                }`}
              >
                {qaResult.grounded
                  ? "Verified Answer (Official Guidelines)"
                  : "Needs Officer / Doctor Review"}
              </span>
            </div>
            <p
              className="font-urdu text-right text-sm font-semibold leading-[1.9]"
              dir="rtl"
              lang="ur"
            >
              {qaResult.answer_ur}
            </p>
            <p
              className={`mt-1 font-medium ${
                isDark ? "text-[#FCD34D]" : "text-[#18181B]"
              }`}
            >
              {qaResult.answer_roman_ur}
            </p>
            <p
              className={`mt-1 ${
                isDark ? "text-[#D4D4D8]" : "text-[#52525B]"
              }`}
            >
              {qaResult.answer_en}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
