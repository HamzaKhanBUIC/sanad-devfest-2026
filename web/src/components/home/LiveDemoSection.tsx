"use client";

import {
  AlertOctagon,
  ArrowRight,
  CheckCircle2,
  FileSearch,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
} from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import type { SessionRecord } from "@/lib/types";
import { EASE, isArabicScript, MaskedLines, Rise, Soft } from "./motion-parts";

interface DemoCaseSpec {
  id: string;
  packId: "healthcare-pk" | "banking-sbp" | "field-ops" | "legal-civic";
  label: string;
  sectorTag: string;
  accent: string;
  summary: string;
  hasPrivacyMask?: boolean;
  steps: {
    stage: string;
    turns: { role: string; text: string; en: string; masked?: boolean }[];
    docTitle?: string;
    docFields?: { k: string; v: string }[];
    verdict?: {
      headline: string;
      conflict: string;
      urdu: string;
      helplineLabel: string;
      helplineValue: string;
    };
  }[];
}

const DEMO_CASES: DemoCaseSpec[] = [
  {
    id: "hc",
    packId: "healthcare-pk",
    label: "Healthcare OPD",
    sectorTag: "Clinic & Prescription",
    accent: "#10B981",
    summary: "Patient states penicillin allergy in Urdu while doctor writes Calamox.",
    steps: [
      {
        stage: "Listening to Urdu consultation",
        turns: [
          {
            role: "Patient",
            text: "Doctor sahab, mere paas Augmentin 625mg ki purani parchi hai aur penicillin se allergy ho chuki hai.",
            en: "I have an old Augmentin 625mg slip and penicillin gave me an allergy before.",
          },
        ],
      },
      {
        stage: "Doctor speaks new prescription",
        turns: [
          {
            role: "Patient",
            text: "Doctor sahab, mere paas Augmentin 625mg ki purani parchi hai aur penicillin se allergy ho chuki hai.",
            en: "I have an old Augmentin 625mg slip and penicillin gave me an allergy before.",
          },
          {
            role: "Doctor",
            text: "Main aap ko Calamox 625mg subah shaam likh raha hoon aur dard ke liye Panadol.",
            en: "Take Calamox 625mg morning and evening, plus Panadol for pain.",
          },
        ],
      },
      {
        stage: "Checking handwritten slip",
        turns: [
          {
            role: "Patient",
            text: "Doctor sahab, mere paas Augmentin 625mg ki purani parchi hai aur penicillin se allergy ho chuki hai.",
            en: "I have an old Augmentin 625mg slip and penicillin gave me an allergy before.",
          },
          {
            role: "Doctor",
            text: "Main aap ko Calamox 625mg subah shaam likh raha hoon aur dard ke liye Panadol.",
            en: "Take Calamox 625mg morning and evening, plus Panadol for pain.",
          },
        ],
        docTitle: "Scanned OPD Prescription",
        docFields: [
          { k: "Medicines", v: "Augmentin, Calamox, Panadol" },
          { k: "Written Dose", v: "1000 mg (spoken 625 mg)" },
          { k: "Allergy Risk", v: "Penicillin Cross-Reaction" },
        ],
      },
      {
        stage: "Safety check blocked harm",
        turns: [
          {
            role: "Patient",
            text: "Doctor sahab, mere paas Augmentin 625mg ki purani parchi hai aur penicillin se allergy ho chuki hai.",
            en: "I have an old Augmentin 625mg slip and penicillin gave me an allergy before.",
          },
          {
            role: "Doctor",
            text: "Main aap ko Calamox 625mg subah shaam likh raha hoon aur dard ke liye Panadol.",
            en: "Take Calamox 625mg morning and evening, plus Panadol for pain.",
          },
        ],
        docTitle: "Scanned OPD Prescription",
        docFields: [
          { k: "Medicines", v: "Augmentin, Calamox, Panadol" },
          { k: "Written Dose", v: "1000 mg (spoken 625 mg)" },
          { k: "Allergy Risk", v: "Penicillin Cross-Reaction" },
        ],
        verdict: {
          headline: "STOP: Action Blocked",
          conflict: "Penicillin allergy plus duplicate amoxicillin-clavulanate and dose mismatch.",
          urdu: "خبردار: آگمینٹن اور کالاموکس دونوں پینسلین ہیں، یہ دوا مت کھائیں۔",
          helplineLabel: "DRAP Helpline",
          helplineValue: "0800-03727",
        },
      },
    ],
  },
  {
    id: "bank",
    packId: "banking-sbp",
    label: "Banking & Fraud",
    sectorTag: "Branch & Phone Desk",
    accent: "#3B82F6",
    hasPrivacyMask: true,
    summary: "Caller asks for an OTP code while the desk promises zero annual fee.",
    steps: [
      {
        stage: "Masking private numbers automatically",
        turns: [
          {
            role: "Caller",
            text: "Mera CNIC [PRIVATE] hai aur mobile OTP [HIDDEN] bhej dein verify karne ke liye.",
            en: "CNIC and bank codes are hidden automatically on screen.",
            masked: true,
          },
        ],
      },
      {
        stage: "Listening to fee promise",
        turns: [
          {
            role: "Caller",
            text: "Mera CNIC [PRIVATE] hai aur mobile OTP [HIDDEN] bhej dein verify karne ke liye.",
            en: "Private numbers hidden automatically.",
            masked: true,
          },
          {
            role: "Officer",
            text: "Yeh plan bilkul free hai, koi annual fee nahi lagegi aur account foran khul jayega.",
            en: "This plan is completely free with no yearly fee.",
          },
        ],
      },
      {
        stage: "Scanning printed account form",
        turns: [
          {
            role: "Caller",
            text: "Mera CNIC [PRIVATE] hai aur mobile OTP [HIDDEN] bhej dein verify karne ke liye.",
            en: "Private numbers hidden automatically.",
            masked: true,
          },
          {
            role: "Officer",
            text: "Yeh plan bilkul free hai, koi annual fee nahi lagegi aur account foran khul jayega.",
            en: "This plan is completely free with no yearly fee.",
          },
        ],
        docTitle: "Account Terms Slip",
        docFields: [
          { k: "Printed Annual Fee", v: "Rs 3,500 per year" },
          { k: "Cooling-Off Window", v: "48 hours mandatory" },
          { k: "OTP Rule", v: "Never read aloud" },
        ],
      },
      {
        stage: "Scam and hidden fee stopped",
        turns: [
          {
            role: "Caller",
            text: "Mera CNIC [PRIVATE] hai aur mobile OTP [HIDDEN] bhej dein verify karne ke liye.",
            en: "Private numbers hidden automatically.",
            masked: true,
          },
          {
            role: "Officer",
            text: "Yeh plan bilkul free hai, koi annual fee nahi lagegi aur account foran khul jayega.",
            en: "This plan is completely free with no yearly fee.",
          },
        ],
        docTitle: "Account Terms Slip",
        docFields: [
          { k: "Printed Annual Fee", v: "Rs 3,500 per year" },
          { k: "Cooling-Off Window", v: "48 hours mandatory" },
          { k: "OTP Rule", v: "Never read aloud" },
        ],
        verdict: {
          headline: "STOP: Action Blocked",
          conflict: "Zero fee promised verbally vs Rs 3,500 printed on form, plus OTP request.",
          urdu: "کسی کو بھی او ٹی پی یا پن کوڈ مت بتائیں، فارم پر فیس لکھی ہے۔",
          helplineLabel: "Cybercrime Helpline",
          helplineValue: "1799",
        },
      },
    ],
  },
  {
    id: "field",
    packId: "field-ops",
    label: "Solar & Field Safety",
    sectorTag: "Plant & Inverter Site",
    accent: "#F59E0B",
    summary: "Technician tries to open a live 640V inverter panel without a safety lock.",
    steps: [
      {
        stage: "Listening to site briefing",
        turns: [
          {
            role: "Technician",
            text: "Ustad ji time kam hai, main DC isolator band kiye baghair inverter khol deta hoon.",
            en: "We are short on time. I will open the solar inverter without shutting DC power off.",
          },
        ],
      },
      {
        stage: "Supervisor asks about gauge reading",
        turns: [
          {
            role: "Technician",
            text: "Ustad ji time kam hai, main DC isolator band kiye baghair inverter khol deta hoon.",
            en: "We are short on time. I will open the solar inverter without shutting DC power off.",
          },
          {
            role: "Supervisor",
            text: "Pehle checklist aur boiler gauge check karein, safety lock lagaya hai ya nahi?",
            en: "Check the permit and gauge first. Did you attach the lockout padlock?",
          },
        ],
      },
      {
        stage: "Checking site tag and reading",
        turns: [
          {
            role: "Technician",
            text: "Ustad ji time kam hai, main DC isolator band kiye baghair inverter khol deta hoon.",
            en: "We are short on time. I will open the solar inverter without shutting DC power off.",
          },
          {
            role: "Supervisor",
            text: "Pehle checklist aur boiler gauge check karein, safety lock lagaya hai ya nahi?",
            en: "Check the permit and gauge first. Did you attach the lockout padlock?",
          },
        ],
        docTitle: "Site Safety & Gauge Photo",
        docFields: [
          { k: "Lockout-Tagout", v: "Missing Padlock" },
          { k: "DC Line Voltage", v: "Live 640V DC" },
          { k: "Oil Temp", v: "96 C (Max safe 85 C)" },
        ],
      },
      {
        stage: "Unsafe work halted immediately",
        turns: [
          {
            role: "Technician",
            text: "Ustad ji time kam hai, main DC isolator band kiye baghair inverter khol deta hoon.",
            en: "We are short on time. I will open the solar inverter without shutting DC power off.",
          },
          {
            role: "Supervisor",
            text: "Pehle checklist aur boiler gauge check karein, safety lock lagaya hai ya nahi?",
            en: "Check the permit and gauge first. Did you attach the lockout padlock?",
          },
        ],
        docTitle: "Site Safety & Gauge Photo",
        docFields: [
          { k: "Lockout-Tagout", v: "Missing Padlock" },
          { k: "DC Line Voltage", v: "Live 640V DC" },
          { k: "Oil Temp", v: "96 C (Max safe 85 C)" },
        ],
        verdict: {
          headline: "STOP: Work Halted",
          conflict: "Missing safety lock on live 640V DC line and oil temperature above limit.",
          urdu: "کام روک دیں: بجلی بند کیے اور سیفٹی لاک لگائے بغیر پینل مت کھولیں۔",
          helplineLabel: "Rescue Emergency",
          helplineValue: "1122",
        },
      },
    ],
  },
  {
    id: "legal",
    packId: "legal-civic",
    label: "Legal & Civic",
    sectorTag: "Utility & Citizen Help",
    accent: "#EC4899",
    summary: "Flags same-day electricity disconnection when no 15-day written notice exists.",
    steps: [
      {
        stage: "Citizen explains billing threat",
        turns: [
          {
            role: "Citizen",
            text: "Line staff keh raha hai ke aaj hi meter kaat denge, jabke mujhe koi written notice nahi mila.",
            en: "Line staff say they will disconnect today even though no written notice arrived.",
          },
        ],
      },
      {
        stage: "Counselor asks to see the bill",
        turns: [
          {
            role: "Citizen",
            text: "Line staff keh raha hai ke aaj hi meter kaat denge, jabke mujhe koi written notice nahi mila.",
            en: "Line staff say they will disconnect today even though no written notice arrived.",
          },
          {
            role: "Counselor",
            text: "Apna electricity bill aur detection notice dikhayein taake notice period check karein.",
            en: "Show the electricity bill and notice so we can check the waiting days.",
          },
        ],
      },
      {
        stage: "Checking NEPRA rules and notice",
        turns: [
          {
            role: "Citizen",
            text: "Line staff keh raha hai ke aaj hi meter kaat denge, jabke mujhe koi written notice nahi mila.",
            en: "Line staff say they will disconnect today even though no written notice arrived.",
          },
          {
            role: "Counselor",
            text: "Apna electricity bill aur detection notice dikhayein taake notice period check karein.",
            en: "Show the electricity bill and notice so we can check the waiting days.",
          },
        ],
        docTitle: "Utility Bill & Notice Check",
        docFields: [
          { k: "Written Notice Days", v: "0 days given (15 required)" },
          { k: "Disputed Charge", v: "Detection bill without lab test" },
          { k: "Authority", v: "NEPRA Consumer Desk" },
        ],
      },
      {
        stage: "Illegal disconnection blocked",
        turns: [
          {
            role: "Citizen",
            text: "Line staff keh raha hai ke aaj hi meter kaat denge, jabke mujhe koi written notice nahi mila.",
            en: "Line staff say they will disconnect today even though no written notice arrived.",
          },
          {
            role: "Counselor",
            text: "Apna electricity bill aur detection notice dikhayein taake notice period check karein.",
            en: "Show the electricity bill and notice so we can check the waiting days.",
          },
        ],
        docTitle: "Utility Bill & Notice Check",
        docFields: [
          { k: "Written Notice Days", v: "0 days given (15 required)" },
          { k: "Disputed Charge", v: "Detection bill without lab test" },
          { k: "Authority", v: "NEPRA Consumer Desk" },
        ],
        verdict: {
          headline: "STOP: Unlawful Action",
          conflict: "Same-day meter disconnection breaks the 15-day written notice rule.",
          urdu: "تحریری نوٹس کے بغیر میٹر نہیں کاٹا جا سکتا، نیپرا میں فوری شکایت کریں۔",
          helplineLabel: "NEPRA Helpline",
          helplineValue: "0800-63772",
        },
      },
    ],
  },
];

function formatFieldLabel(key: string): string {
  return key
    .replace(/_/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function formatFieldValue(val: unknown): string {
  if (val === null || val === undefined || val === "") return "Not shown";
  if (Array.isArray(val)) return val.map((x) => formatFieldValue(x)).join(", ");
  if (typeof val === "object") return JSON.stringify(val);
  const str = String(val).trim();
  if (/^[a-z0-9]+(_[a-z0-9]+)+$/.test(str)) {
    const clean = str.replace(/_/g, " ");
    return clean.charAt(0).toUpperCase() + clean.slice(1);
  }
  return str;
}

export function LiveDemoSection() {
  const sectionRef = useRef<HTMLElement>(null);
  const reduce = useReducedMotion();
  const [caseIdx, setCaseIdx] = useState(0);
  const [stepIdx, setStepIdx] = useState(0);
  const [inView, setInView] = useState(false);
  const [userPaused, setUserPaused] = useState<boolean | null>(null);
  const [liveBusy, setLiveBusy] = useState(false);
  const [liveError, setLiveError] = useState<string | null>(null);
  const [liveSession, setLiveSession] = useState<SessionRecord | null>(null);

  const activeCase = DEMO_CASES[caseIdx];
  const paused = userPaused ?? Boolean(reduce);

  useEffect(() => {
    const el = sectionRef.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([entry]) => setInView(entry.isIntersecting),
      { threshold: 0.25 }
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    if (!inView || paused || liveSession) return;
    const timer = setInterval(() => {
      setStepIdx((prev) => (prev + 1) % activeCase.steps.length);
    }, 2400);
    return () => clearInterval(timer);
  }, [inView, paused, activeCase.steps.length, liveSession]);

  const handleSelectCase = (idx: number) => {
    setCaseIdx(idx);
    setStepIdx(0);
    setLiveSession(null);
    setLiveError(null);
    setUserPaused(false);
  };

  const handleRunRealLiveCheck = async () => {
    setLiveBusy(true);
    setLiveError(null);
    try {
      const created = await api.createSession(activeCase.packId, "ur", "Live Homepage Demo");
      let updated = await api.replayScenario(created.session_id);
      try {
        updated = await api.runSampleVlm(created.session_id);
      } catch {
        // Keep the live replayed session even if sample photo step skips
      }
      setLiveSession(updated);
      setStepIdx(activeCase.steps.length - 1);
    } catch {
      setLiveError("Live server check could not finish right now. Try opening the portal directly.");
    } finally {
      setLiveBusy(false);
    }
  };

  const currentStep = activeCase.steps[stepIdx];
  const progressPct = liveSession ? 100 : ((stepIdx + 1) / activeCase.steps.length) * 100;

  const turnsToRender: Array<{ role: string; text: string; en: string; masked?: boolean }> =
    liveSession
      ? liveSession.turns.slice(0, 3).map((t) => ({
          role: t.role_label || t.speaker,
          text: t.redacted_text || t.text,
          en: t.translated_en || "",
          masked: t.pii_masked_count > 0,
        }))
      : currentStep.turns;

  const latestDoc = liveSession?.evidence?.length
    ? [...liveSession.evidence]
        .reverse()
        .find((doc) => Object.keys(doc.extracted_fields || {}).length > 0) ||
      liveSession.evidence[liveSession.evidence.length - 1]
    : undefined;
  const docFieldsToRender =
    latestDoc && Object.keys(latestDoc.extracted_fields || {}).length > 0
      ? Object.entries(latestDoc.extracted_fields || {})
          .slice(0, 4)
          .map(([k, v]) => ({ k: formatFieldLabel(k), v: formatFieldValue(v) }))
      : currentStep.docFields;

  const topAlert = liveSession?.alerts?.[0];
  const preferredUrduText =
    liveSession?.accessible_summary?.urdu_script &&
    isArabicScript(liveSession.accessible_summary.urdu_script)
      ? liveSession.accessible_summary.urdu_script
      : topAlert?.follow_up_ur ||
        liveSession?.accessible_summary?.urdu_script ||
        "براہ کرم حفاظتی کارڈ چیک کریں۔";

  const liveVerdict = liveSession
    ? {
        headline:
          liveSession.status === "hard_veto"
            ? "STOP: Action Blocked"
            : liveSession.status === "requires_human_review" || liveSession.status === "warning"
            ? "Caution: Review Needed"
            : "Verified Safe",
        conflict:
          topAlert?.title ||
          liveSession.accessible_summary?.english_summary ||
          liveSession.title ||
          "Live check completed.",
        urdu: preferredUrduText,
        helplineLabel:
          liveSession.accessible_summary?.escalation?.authority ||
          currentStep.verdict?.helplineLabel ||
          "Official Helpline",
        helplineValue:
          liveSession.accessible_summary?.escalation?.helpline ||
          currentStep.verdict?.helplineValue ||
          "Ready",
        isVeto: liveSession.status === "hard_veto",
      }
    : currentStep.verdict
    ? { ...currentStep.verdict, isVeto: true }
    : null;

  const stageStep = liveSession ? 3 : stepIdx >= 3 ? 3 : stepIdx === 2 ? 2 : 1;

  return (
    <section
      id="demo"
      ref={sectionRef}
      aria-labelledby="demo-heading"
      className="bg-[#0B0F14] py-[clamp(72px,10vw,150px)] text-[#F4F4F5]"
    >
      <div className="editorial-gutter mx-auto max-w-[1440px]">
        <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:gap-8">
          {/* Left control column */}
          <div className="flex flex-col justify-between gap-6 lg:col-span-4">
            <div>
              <MaskedLines
                id="demo-heading"
                as="h2"
                className="font-display text-[clamp(34px,4.4vw,68px)] leading-[0.98] font-bold tracking-[-0.035em]"
                lines={["Watch it catch", <Soft key="s">real mistakes.</Soft>]}
              />
              <Rise i={1}>
                <p className="mt-4 max-w-[38ch] text-base leading-relaxed text-[#9CA3AF]">
                  Pick a case below. Watch how it flags conflicts step by step, or hit the green
                  button to run the real server check right now.
                </p>
              </Rise>

              <div className="mt-6 space-y-1.5" role="tablist" aria-label="Demo scenarios">
                {DEMO_CASES.map((item, idx) => {
                  const selected = idx === caseIdx;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      role="tab"
                      aria-selected={selected}
                      onClick={() => handleSelectCase(idx)}
                      className={`press-tactile flex w-full cursor-pointer items-center justify-between gap-3 rounded-xl px-4 py-3 text-left transition-colors ${
                        selected
                          ? "bg-white text-[#0B0F14]"
                          : "bg-white/5 text-[#D1D5DB] hover:bg-white/10"
                      }`}
                    >
                      <div className="min-w-0">
                        <span className="block text-sm font-bold">{item.label}</span>
                        <span
                          className={`block truncate text-xs ${
                            selected ? "text-[#4B5563]" : "text-[#9CA3AF]"
                          }`}
                        >
                          {item.sectorTag}
                        </span>
                      </div>
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: item.accent }}
                        aria-hidden="true"
                      />
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-3">
              <div className="flex flex-wrap gap-2.5">
                <button
                  type="button"
                  disabled={liveBusy}
                  onClick={() => void handleRunRealLiveCheck()}
                  className="press-tactile inline-flex min-h-[44px] flex-1 cursor-pointer items-center justify-center gap-2 rounded-full bg-[#10B981] px-5 text-sm font-bold text-[#052E16] whitespace-nowrap hover:bg-[#34D399] disabled:opacity-60"
                >
                  {liveBusy ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Play className="h-4 w-4" aria-hidden="true" />
                  )}
                  <span>{liveBusy ? "Running Live Check..." : "Run Real Live Check"}</span>
                </button>
                <Link
                  href={`/portal/${activeCase.packId}`}
                  className="press-tactile inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-full border border-white/25 px-5 text-sm font-semibold text-white whitespace-nowrap hover:border-white hover:bg-white/10"
                >
                  <span>Open Portal</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </div>

              {liveError && (
                <p role="alert" className="text-xs font-medium text-[#FCA5A5]">
                  {liveError}
                </p>
              )}
            </div>
          </div>

          {/* Right interactive live frame */}
          <Rise i={1} className="lg:col-span-8">
            <div className="overflow-hidden rounded-[22px] border border-white/12 bg-[#121720]">
              {/* Frame Top Bar */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 bg-[#0E131A] px-5 py-3.5">
                <div className="flex flex-wrap items-center gap-2.5">
                  <span
                    className="h-2.5 w-2.5 rounded-full"
                    style={{ backgroundColor: liveSession ? "#10B981" : activeCase.accent }}
                  />
                  <span className="text-sm font-bold text-white">{activeCase.label}</span>
                  <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-[11px] font-semibold text-[#D1D5DB]">
                    {liveSession ? "Live Server Result" : currentStep.stage}
                  </span>
                </div>

                {liveSession ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      href={`/session/${liveSession.session_id}`}
                      className="press-tactile inline-flex min-h-[34px] items-center gap-1 rounded-full bg-white px-3 text-xs font-bold text-[#0B0F14] hover:bg-[#E5E7EB]"
                    >
                      <span>Open Full Session</span>
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Link>
                    <Link
                      href={`/card/${liveSession.session_id}`}
                      className="press-tactile inline-flex min-h-[34px] items-center gap-1 rounded-full border border-[#34D399]/50 bg-[#064E3B] px-3 text-xs font-semibold text-[#A7F3D0] hover:bg-[#065F46]"
                    >
                      <Smartphone className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Open Phone Card</span>
                    </Link>
                  </div>
                ) : (
                  <div className="hidden items-center gap-1.5 sm:flex" aria-hidden="true">
                    {[
                      [1, "Voice"],
                      [2, "Paper"],
                      [3, "Verdict"],
                    ].map(([num, name]) => {
                      const active = stageStep >= Number(num);
                      return (
                        <span
                          key={name}
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                            active
                              ? "bg-white/15 text-white"
                              : "bg-white/5 text-white/40"
                          }`}
                        >
                          {num}. {name}
                        </span>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Frame Body: 2-Column Live Conversation & Verdict */}
              <div className="grid grid-cols-1 gap-5 p-5 md:grid-cols-12">
                {/* Conversation & Paper Slip */}
                <div className="space-y-4 md:col-span-7">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[#9CA3AF]">
                      1. Spoken Conversation
                    </h3>
                    {activeCase.hasPrivacyMask && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#1E3A8A]/40 px-2.5 py-0.5 text-[11px] font-semibold text-[#93C5FD]">
                        <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                        <span>Private numbers hidden</span>
                      </span>
                    )}
                  </div>

                  <div className="space-y-2.5">
                    <AnimatePresence mode="popLayout" initial={false}>
                      {turnsToRender.map((t, idx) => (
                        <motion.div
                          key={`${activeCase.id}-${idx}-${t.role}`}
                          initial={reduce ? false : { opacity: 0, y: 10 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={reduce ? undefined : { opacity: 0 }}
                          transition={{ duration: 0.25, ease: EASE }}
                          className="rounded-xl border border-white/10 bg-[#19202B] p-3.5"
                        >
                          <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-[#9CA3AF]">
                            <span>{t.role}</span>
                            {t.masked && (
                              <span className="text-[#93C5FD]">Private info hidden</span>
                            )}
                          </div>
                          <p
                            className="mt-1 text-sm leading-snug text-white"
                            dir={isArabicScript(t.text) ? "rtl" : "ltr"}
                          >
                            {t.text}
                          </p>
                          {t.en && (
                            <p className="mt-1 text-xs leading-snug text-[#9CA3AF]">{t.en}</p>
                          )}
                        </motion.div>
                      ))}
                    </AnimatePresence>
                  </div>

                  {/* Paper Check Card */}
                  {docFieldsToRender && docFieldsToRender.length > 0 && (
                    <motion.div
                      initial={reduce ? false : { opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      className="rounded-xl border border-white/12 bg-[#0E131A] p-4"
                    >
                      <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#D1D5DB]">
                        <FileSearch className="h-3.5 w-3.5 text-[#34D399]" aria-hidden="true" />
                        <span>
                          2.{" "}
                          {latestDoc && Object.keys(latestDoc.extracted_fields || {}).length > 0
                            ? latestDoc.title
                            : currentStep.docTitle || "Paper Check"}
                        </span>
                      </div>
                      <dl className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                        {docFieldsToRender.map((f) => (
                          <div key={f.k} className="rounded-lg bg-white/5 px-3 py-2">
                            <dt className="text-[11px] text-[#9CA3AF]">{f.k}</dt>
                            <dd className="mt-0.5 text-xs font-semibold text-white">{f.v}</dd>
                          </div>
                        ))}
                      </dl>
                    </motion.div>
                  )}
                </div>

                {/* Right Verdict & Citizen Card */}
                <div className="flex flex-col justify-between md:col-span-5">
                  <div className="space-y-3">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[#9CA3AF]">
                      3. Safety Verdict &amp; Urdu Card
                    </h3>

                    {liveVerdict ? (
                      <motion.div
                        key={liveVerdict.headline + liveVerdict.conflict}
                        initial={reduce ? false : { opacity: 0, scale: 0.98 }}
                        animate={{ opacity: 1, scale: 1 }}
                        transition={{ duration: 0.3, ease: EASE }}
                        className={`space-y-3 rounded-xl border p-4 ${
                          liveVerdict.isVeto
                            ? "border-[#7F1D1D] bg-[#2D1014] text-[#FEE2E2]"
                            : "border-[#065F46] bg-[#063A2B] text-[#D1FAE5]"
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          {liveVerdict.isVeto ? (
                            <AlertOctagon
                              className="h-5 w-5 shrink-0 text-[#F87171]"
                              aria-hidden="true"
                            />
                          ) : (
                            <CheckCircle2
                              className="h-5 w-5 shrink-0 text-[#34D399]"
                              aria-hidden="true"
                            />
                          )}
                          <span className="text-base font-bold">{liveVerdict.headline}</span>
                        </div>

                        <p className="text-xs leading-relaxed opacity-90">{liveVerdict.conflict}</p>

                        <div className="rounded-lg bg-black/25 p-3">
                          <span className="block text-[10px] font-bold uppercase tracking-wider opacity-75">
                            Citizen Urdu Alert
                          </span>
                          <p
                            className={`mt-1 text-base font-bold ${
                              isArabicScript(liveVerdict.urdu)
                                ? "font-urdu leading-[1.8]"
                                : "leading-snug"
                            }`}
                            dir={isArabicScript(liveVerdict.urdu) ? "rtl" : "ltr"}
                            lang={isArabicScript(liveVerdict.urdu) ? "ur" : "en"}
                          >
                            {liveVerdict.urdu}
                          </p>
                        </div>

                        <div className="flex flex-col gap-0.5 rounded-lg bg-black/20 px-3 py-2.5 text-xs">
                          <span className="text-[10px] font-bold uppercase tracking-wider opacity-70">
                            Escalation
                          </span>
                          <span className="font-semibold">{liveVerdict.helplineLabel}</span>
                          <span className="font-mono-tabular font-bold text-white">
                            {liveVerdict.helplineValue}
                          </span>
                        </div>
                      </motion.div>
                    ) : (
                      <div className="flex min-h-[220px] flex-col items-center justify-center rounded-xl border border-dashed border-white/15 bg-[#0E131A]/70 p-5 text-center">
                        <ShieldAlert className="h-6 w-6 text-[#9CA3AF]" aria-hidden="true" />
                        <p className="mt-2.5 text-sm font-semibold text-white">
                          Checking rules and slip...
                        </p>
                        <p className="mt-1 text-xs text-[#9CA3AF]">
                          Sanad checks every spoken detail against the paper slip before clearance.
                        </p>
                      </div>
                    )}
                  </div>

                  <p className="mt-4 text-xs leading-relaxed text-[#9CA3AF]">
                    {activeCase.summary}
                  </p>
                </div>
              </div>

              {/* Bottom Playback Controls Bar */}
              <div className="flex flex-wrap items-center gap-3 border-t border-white/10 bg-[#0E131A] px-5 py-3">
                <button
                  type="button"
                  onClick={() => {
                    if (liveSession) {
                      setLiveSession(null);
                      setStepIdx(0);
                      setUserPaused(false);
                    } else {
                      setUserPaused(!paused);
                    }
                  }}
                  className="press-tactile inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-full bg-white/10 px-4 text-xs font-semibold text-white hover:bg-white/20"
                >
                  {liveSession ? (
                    <>
                      <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Replay Walkthrough</span>
                    </>
                  ) : paused ? (
                    <>
                      <Play className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Play</span>
                    </>
                  ) : (
                    <>
                      <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Pause</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setLiveSession(null);
                    setStepIdx(0);
                    setUserPaused(false);
                  }}
                  aria-label="Restart demo walkthrough"
                  className="press-tactile inline-flex min-h-[36px] cursor-pointer items-center gap-1 rounded-full bg-white/5 px-3 text-xs font-medium text-[#D1D5DB] hover:bg-white/15"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Restart</span>
                </button>

                <div
                  className="relative h-1.5 min-w-[100px] flex-1 overflow-hidden rounded-full bg-white/15"
                  aria-hidden="true"
                >
                  <div
                    className="h-full rounded-full transition-all duration-300"
                    style={{
                      width: `${progressPct}%`,
                      backgroundColor: liveSession ? "#10B981" : activeCase.accent,
                    }}
                  />
                </div>

                <span className="text-xs font-medium text-[#9CA3AF] tabular-nums">
                  {liveSession
                    ? `Live Verified (${liveSession.session_id})`
                    : `Step ${stepIdx + 1} / ${activeCase.steps.length}`}
                </span>
              </div>
            </div>
          </Rise>
        </div>
      </div>
    </section>
  );
}
