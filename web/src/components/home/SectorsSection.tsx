"use client";

import { ArrowRight, KeyRound, Loader2, Play, PlusCircle } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "@/lib/api";
import { resolvePortalConfig } from "@/lib/portal-themes";
import type { PackSummary } from "@/lib/types";
import { EASE, MaskedLines, Rise, Soft } from "./motion-parts";

interface SectorMeta {
  shortLabel: string;
  goesWrong: string;
  sanadChecks: string;
  helpline: string;
  citizenLine: string;
  citizenLineUr: string;
}

function getSectorMeta(pack: PackSummary): SectorMeta {
  if (pack.pack_id === "healthcare-pk") {
    return {
      shortLabel: "OPD and Pharmacy",
      goesWrong: "Duplicate brand medicines, penicillin allergies, and handwritten dose slips.",
      sanadChecks: "Active ingredients, allergy warnings, dengue NSAIDs, and written dose counts.",
      helpline: "DRAP Helpline 0800-03727",
      citizenLine: "Stop before buying or taking the medicine. Ask your doctor for a safe substitute.",
      citizenLineUr: "دوا لینے سے پہلے رکیں اور ڈاکٹر سے محفوظ متبادل دوا پوچھیں۔",
    };
  }
  if (pack.pack_id === "banking-sbp") {
    return {
      shortLabel: "Branch and Phone Fraud",
      goesWrong: "Agents promise zero fees in speech, or scammers pressure callers for OTPs.",
      sanadChecks: "Printed account fee sheets, 48-hour cooling-off rights, and hidden bank codes.",
      helpline: "State Bank & Cybercrime 1799",
      citizenLine: "Never read an OTP or PIN out loud. Read the printed fee table before signing.",
      citizenLineUr: "کسی کو بھی او ٹی پی یا پن کوڈ مت بتائیں اور دستخط سے پہلے فیس چیک کریں۔",
    };
  }
  if (pack.pack_id === "field-ops") {
    return {
      shortLabel: "Solar, Boiler and Plant",
      goesWrong: "Crew rush live electrical or steam work without safety padlocks or gauge checks.",
      sanadChecks: "Lockout-Tagout sign-off, safe temperature and pressure limits, and spoken gauges.",
      helpline: "Rescue Emergency 1122",
      citizenLine: "Halt work now until power isolation, lockout tag, and safe gauge limits check out.",
      citizenLineUr: "بجلی بند کیے اور سیفٹی لاک لگائے بغیر کام شروع نہ کریں۔",
    };
  }
  if (pack.pack_id === "legal-civic") {
    return {
      shortLabel: "Utilities, Rent and Rights",
      goesWrong: "Threats to cut electricity today without written notice or proper meter testing.",
      sanadChecks: "15-day written notice rules, lab-test requirements, and workplace safety protections.",
      helpline: "NEPRA 0800-63772, Legal 1099",
      citizenLine: "No utility line can be cut without a written notice. File an immediate complaint.",
      citizenLineUr: "تحریری نوٹس کے بغیر میٹر نہیں کاٹا جا سکتا، سرکاری ہیلپ لائن پر شکایت کریں۔",
    };
  }
  if (pack.pack_id === "agri-mandi") {
    return {
      shortLabel: "Mandi and Seed Supply",
      goesWrong: "Extra mandi commissions, forced bundle sales, and missing weighbridge slips.",
      sanadChecks: "Commission rate caps, Kissan Card subsidy rules, and printed weight receipts.",
      helpline: "Agri Helpline 0800-17000",
      citizenLine: "Demand a printed receipt and refuse any forced extra item tie-ins.",
      citizenLineUr: "منڈی میں سرکاری رسید ضرور لیں اور زبردستی اضافی سامان خریدنے سے انکار کریں۔",
    };
  }
  if (pack.pack_id === "telecom-pta") {
    return {
      shortLabel: "SIM and Mobile Wallet",
      goesWrong: "Extra SIM cards issued on CNICs or unexplained daily balance cuts.",
      sanadChecks: "Biometric SIM rules, clear consent for paid packs, and unauthorized deduction claims.",
      helpline: "PTA Complaint 0800-55055",
      citizenLine: "Shut off unapproved paid services immediately and report unauthorized SIMs to PTA.",
      citizenLineUr: "بغیر اجازت کٹنے والی سروس فوراً بند کروائیں اور پی ٹی اے پر شکایت کریں۔",
    };
  }
  return {
    shortLabel: pack.industry,
    goesWrong:
      pack.description || `Spoken claims or printed slips that break ${pack.industry} rules.`,
    sanadChecks: "Spoken words vs written terms, required checklists, and hard numeric limits.",
    helpline: "Sector Supervisor and Helpline",
    citizenLine: `Follow the Urdu citizen card and confirm ${pack.name} rules before moving forward.`,
    citizenLineUr: "آگے بڑھنے سے پہلے تصدیق شدہ اردو کارڈ اور سرکاری اصول چیک کریں۔",
  };
}

export function SectorsSection({
  packs,
  loading,
}: {
  packs: PackSummary[];
  loading: boolean;
}) {
  const router = useRouter();
  const reduce = useReducedMotion();
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [busyPack, setBusyPack] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const safeIdx = packs.length > 0 ? Math.min(selectedIdx, packs.length - 1) : 0;
  const selectedPack = packs[safeIdx] || null;
  const theme = selectedPack ? resolvePortalConfig(selectedPack) : null;
  const meta = selectedPack ? getSectorMeta(selectedPack) : null;

  const handleQuickSession = async (pack: PackSummary) => {
    setBusyPack(pack.pack_id);
    setActionError(null);
    try {
      const sess = await api.createSession(pack.pack_id, pack.language_default);
      if (!pack.is_custom) {
        await api.replayScenario(sess.session_id);
      }
      router.push(`/session/${sess.session_id}`);
    } catch {
      setActionError("Could not start a live session right now. Try opening the sector portal.");
      setBusyPack(null);
    }
  };

  return (
    <section
      id="sectors"
      aria-labelledby="sectors-heading"
      className="bg-[#EAE6DE] py-[clamp(72px,10vw,150px)] text-[#111316]"
    >
      <div className="editorial-gutter mx-auto max-w-[1440px]">
        <div className="grid gap-8 lg:grid-cols-12">
          <MaskedLines
            id="sectors-heading"
            as="h2"
            className="font-display text-[clamp(34px,4.8vw,78px)] leading-[0.96] font-bold tracking-[-0.035em] lg:col-span-8"
            lines={[
              packs.length > 0 ? `${packs.length} sectors.` : "Every sector.",
              <Soft key="s">One safety desk.</Soft>,
            ]}
          />
          <Rise i={1} className="self-end lg:col-span-4">
            <p className="max-w-[32ch] text-base leading-relaxed text-[#45474D] sm:text-lg">
              Every field opens its own desk with dedicated rules, local login details, and an Urdu
              phone card for the citizen.
            </p>
          </Rise>
        </div>

        {loading ? (
          <div className="mt-12 grid gap-4 lg:grid-cols-12">
            <div className="space-y-2 lg:col-span-4">
              {[1, 2, 3, 4].map((k) => (
                <div key={k} className="h-16 animate-pulse rounded-2xl bg-[#DCD7CD]" />
              ))}
            </div>
            <div className="h-96 animate-pulse rounded-[24px] bg-[#121316]/10 lg:col-span-8" />
          </div>
        ) : selectedPack && theme && meta ? (
          <Rise className="mt-12 grid gap-5 lg:grid-cols-12">
            {/* Left Sector Tablist */}
            <div
              role="tablist"
              aria-label="Available sectors"
              className="flex flex-wrap gap-2 lg:col-span-4 lg:flex-col"
            >
              {packs.map((pack, idx) => {
                const pTheme = resolvePortalConfig(pack);
                const pMeta = getSectorMeta(pack);
                const active = idx === safeIdx;
                return (
                  <button
                    key={pack.pack_id}
                    type="button"
                    role="tab"
                    id={`sector-tab-${pack.pack_id}`}
                    aria-selected={active}
                    aria-controls="sector-detail-panel"
                    onClick={() => {
                      setSelectedIdx(idx);
                      setActionError(null);
                    }}
                    className={`press-tactile flex-1 cursor-pointer rounded-2xl px-4 py-3.5 text-left transition-colors lg:flex-none lg:px-5 lg:py-4 ${
                      active
                        ? "bg-[#111316] text-white"
                        : "bg-[#F6F5F3] text-[#111316] hover:bg-white"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-base font-bold tracking-tight">
                        {pTheme.portalTitle}
                      </span>
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: pTheme.colors.accentBg }}
                        aria-hidden="true"
                      />
                    </div>
                    <span
                      className={`mt-0.5 block text-xs ${
                        active ? "text-white/70" : "text-[#5A5C62]"
                      }`}
                    >
                      {pMeta.shortLabel}
                    </span>
                  </button>
                );
              })}

              <Link
                href="/studio"
                className="press-tactile mt-1 inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-[#111316]/25 px-4 text-sm font-semibold text-[#111316] hover:border-[#111316] hover:bg-white/70"
              >
                <PlusCircle className="h-4 w-4" aria-hidden="true" />
                <span>Add Your Own Sector</span>
              </Link>
            </div>

            {/* Right Showcase Card */}
            <div
              role="tabpanel"
              id="sector-detail-panel"
              aria-labelledby={`sector-tab-${selectedPack.pack_id}`}
              className="rounded-[24px] bg-[#111316] p-6 text-white sm:p-9 lg:col-span-8"
            >
              <motion.div
                key={selectedPack.pack_id}
                initial={reduce ? false : { opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.3, ease: EASE }}
              >
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <p className="text-xs font-bold uppercase tracking-wider text-white/60">
                      {theme.institutionLabel}
                    </p>
                    <h3 className="font-display mt-1 text-[clamp(24px,2.8vw,38px)] leading-tight font-bold tracking-[-0.025em]">
                      {theme.portalTitle}
                    </h3>
                    <p
                      className="font-urdu mt-1 text-lg font-semibold leading-[1.8] text-white/80"
                      dir="rtl"
                      lang="ur"
                    >
                      {theme.urduTitle}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 rounded-xl border border-white/15 bg-white/5 px-3.5 py-2 text-xs text-white/90">
                    <KeyRound className="h-3.5 w-3.5 text-white/60" aria-hidden="true" />
                    <span>
                      User: <strong className="text-white">{theme.demoUsername}</strong>
                    </span>
                    <span className="rounded bg-white/10 px-1.5 py-0.5 font-mono-tabular font-bold text-white">
                      PIN {theme.demoPassword || "1234"}
                    </span>
                  </div>
                </div>

                <dl className="mt-8 grid gap-x-8 gap-y-5 sm:grid-cols-2">
                  <div>
                    <dt className="text-xs font-semibold uppercase tracking-wider text-white/55">
                      What goes wrong
                    </dt>
                    <dd className="mt-1 text-sm leading-relaxed text-white/90 sm:text-base">
                      {meta.goesWrong}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs font-semibold uppercase tracking-wider text-white/55">
                      What Sanad checks
                    </dt>
                    <dd className="mt-1 text-sm leading-relaxed text-white/90 sm:text-base">
                      {meta.sanadChecks}
                    </dd>
                  </div>
                </dl>

                <div
                  className="mt-7 rounded-2xl p-5"
                  style={{
                    backgroundColor: theme.colors.accentBg,
                    color: theme.colors.accentText,
                  }}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold uppercase tracking-wider opacity-85">
                    <span>What Sanad tells the citizen</span>
                    <span>{meta.helpline}</span>
                  </div>
                  <p className="mt-1.5 text-base font-bold leading-snug sm:text-lg">
                    {meta.citizenLine}
                  </p>
                  <p
                    className="font-urdu mt-1.5 text-base font-semibold leading-[1.8]"
                    dir="rtl"
                    lang="ur"
                  >
                    {meta.citizenLineUr}
                  </p>
                </div>

                {actionError && (
                  <p role="alert" className="mt-4 text-xs font-medium text-[#FCA5A5]">
                    {actionError}
                  </p>
                )}

                <div className="mt-7 flex flex-wrap items-center gap-3">
                  <Link
                    href={`/portal/${selectedPack.pack_id}`}
                    className="press-tactile inline-flex min-h-[44px] items-center gap-2 rounded-full bg-white px-6 text-sm font-bold text-[#111316] whitespace-nowrap hover:bg-[#E5E7EB]"
                  >
                    <span>Open Sector Portal</span>
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                  <button
                    type="button"
                    disabled={Boolean(busyPack)}
                    onClick={() => void handleQuickSession(selectedPack)}
                    className="press-tactile inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-full border border-white/30 px-5 text-sm font-semibold text-white whitespace-nowrap hover:border-white hover:bg-white/10 disabled:opacity-60"
                  >
                    {busyPack === selectedPack.pack_id ? (
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <Play className="h-4 w-4" aria-hidden="true" />
                    )}
                    <span>Start Quick Live Session</span>
                  </button>
                </div>
              </motion.div>
            </div>
          </Rise>
        ) : null}
      </div>
    </section>
  );
}
