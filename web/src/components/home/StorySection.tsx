"use client";

import { AlertOctagon, CheckCircle2, FileText, Mic, PhoneCall, ShieldCheck } from "lucide-react";
import {
  AnimatePresence,
  motion,
  useMotionValueEvent,
  useReducedMotion,
  useScroll,
  useSpring,
} from "motion/react";
import { useRef, useState } from "react";
import { EASE } from "./motion-parts";

interface StoryBeat {
  step: string;
  pillLabel: string;
  title: string;
  urduTitle: string;
  body: string;
  bg: string;
  text: string;
  muted: string;
  accent: string;
  cardBg: string;
  cardBorder: string;
  quoteSpeaker: string;
  quoteUrdu: string;
  quoteEn: string;
  slipLabel: string;
  slipValue: string;
  verdictTitle: string;
  verdictNote: string;
  isDanger?: boolean;
}

const STORY_BEATS: StoryBeat[] = [
  {
    step: "Step 01, 11:15 AM",
    pillLabel: "11:15 AM",
    title: "Haji Bashir walks into the clinic.",
    urduTitle: "مریض نے اپنی الرجی اور پرانی پرچی دکھائی",
    body: "He mentions his penicillin rash in Urdu. He hands over last month's slip listing Augmentin 625mg.",
    bg: "#F3EFE6",
    text: "#111316",
    muted: "#4B5563",
    accent: "#0C5E44",
    cardBg: "#FFFFFF",
    cardBorder: "#D6D1C7",
    quoteSpeaker: "Patient (Urdu)",
    quoteUrdu: "مجھے پینسلین سے پہلے ریش اور الرجی ہو چکی ہے۔",
    quoteEn: "Penicillin gave me a rash and allergic reaction before.",
    slipLabel: "Previous Clinic Slip",
    slipValue: "Augmentin 625mg + Risek 20mg",
    verdictTitle: "Listening live",
    verdictNote: "Allergy warning and old prescription saved from Urdu audio.",
  },
  {
    step: "Step 02, Same Drug",
    pillLabel: "Same Drug",
    title: "New name. Same drug.",
    urduTitle: "مختلف برانڈ نام، لیکن اندر سے ایک ہی دوا",
    body: "During a busy rush, the doctor prescribes Calamox 625mg and marks 1000mg on paper. Different label, identical penicillin inside.",
    bg: "#E7E2D8",
    text: "#111316",
    muted: "#4B5563",
    accent: "#B45309",
    cardBg: "#FFFFFF",
    cardBorder: "#D6D1C7",
    quoteSpeaker: "Doctor (Spoken)",
    quoteUrdu: "میں آپ کو کالاموکس 625mg صبح شام لکھ رہا ہوں۔",
    quoteEn: "Take Calamox 625mg morning and evening.",
    slipLabel: "Written Mismatch",
    slipValue: "Paper reads 1000mg vs 625mg spoken",
    verdictTitle: "Checking voice against paper",
    verdictNote: "Duplicate ingredient and dose discrepancy detected.",
  },
  {
    step: "Step 03, Caught",
    pillLabel: "Blocked",
    title: "Caught in under a second.",
    urduTitle: "خطرہ: دوا دینے سے پہلے فوری روک دیا گیا",
    body: "Before Haji Bashir reaches the pharmacy counter, Sanad stops the order and highlights the spoken vs. written conflict.",
    bg: "#0D1117",
    text: "#F9FAFB",
    muted: "#9CA3AF",
    accent: "#F04438",
    cardBg: "#161B22",
    cardBorder: "#7F1D1D",
    quoteSpeaker: "Safety Rule Triggered",
    quoteUrdu: "خبردار: آگمینٹن اور کالاموکس دونوں ایک ہی دوا ہیں۔",
    quoteEn: "STOP: Penicillin allergy and duplicate amoxicillin-clavulanate.",
    slipLabel: "Blocked Immediately",
    slipValue: "Action Blocked: Confirm safe drug with doctor",
    verdictTitle: "STOP: Action Blocked",
    verdictNote: "Dispensing halted in 0.4s before any pill was handed out.",
    isDanger: true,
  },
  {
    step: "Step 04, Citizen Card",
    pillLabel: "Urdu Card",
    title: "No English reading needed.",
    urduTitle: "ہر شہری کے لیے آسان اردو کارڈ اور ہیلپ لائن",
    body: "He leaves with a red/green visual card on his phone, plain Urdu guidance, and the direct DRAP helpline.",
    bg: "#0A3628",
    text: "#ECFDF5",
    muted: "#A7F3D0",
    accent: "#34D399",
    cardBg: "#064E3B",
    cardBorder: "#059669",
    quoteSpeaker: "Citizen Phone Card",
    quoteUrdu: "یہ دوا مت کھائیں، ڈاکٹر سے متبادل دوا پوچھیں۔",
    quoteEn: "Do not take these together. Ask for a non-penicillin option.",
    slipLabel: "Official Helpline",
    slipValue: "DRAP Helpline 0800-03727",
    verdictTitle: "Citizen Protected",
    verdictNote: "Urdu audio card, large captions, and receipt ready.",
  },
];

function BeatVisualArtifact({ beatIndex, beat }: { beatIndex: number; beat: StoryBeat }) {
  if (beatIndex === 0) {
    return (
      <div className="flex items-center justify-between gap-3 rounded-xl border border-[#D6D1C7] bg-[#F7F5F0] px-4 py-2.5 text-[#111316]">
        <div className="flex items-center gap-2 text-xs font-semibold">
          <Mic className="h-3.5 w-3.5 text-[#0C5E44]" aria-hidden="true" />
          <span>Urdu voice stream</span>
        </div>
        <div className="flex h-4 items-end gap-1" aria-hidden="true">
          {[0.45, 0.9, 0.65, 1, 0.55, 0.8].map((h, k) => (
            <span
              key={k}
              className="animate-eq-bar w-1 rounded-full bg-[#0C5E44]"
              style={{ height: `${Math.round(h * 14)}px`, animationDelay: `${k * 110}ms` }}
            />
          ))}
        </div>
      </div>
    );
  }

  if (beatIndex === 1) {
    return (
      <div className="grid grid-cols-2 gap-2 rounded-xl border border-[#F59E0B]/40 bg-[#FFFBEB] p-3 text-xs text-[#78350F]">
        <div>
          <span className="block text-[10px] font-bold uppercase tracking-wider opacity-75">
            Active Ingredient Match
          </span>
          <span className="font-bold">Augmentin = Calamox</span>
        </div>
        <div>
          <span className="block text-[10px] font-bold uppercase tracking-wider opacity-75">
            Strength Flag
          </span>
          <span className="font-bold">625mg spoken vs 1000mg paper</span>
        </div>
      </div>
    );
  }

  if (beatIndex === 2) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#F04438]/40 bg-[#450A0A]/50 px-4 py-2.5 text-xs text-[#FECACA]">
        <span className="inline-flex items-center gap-1.5 font-bold">
          <AlertOctagon className="h-3.5 w-3.5 text-[#F87171]" aria-hidden="true" />
          <span>2 Hard Stop Rules Triggered</span>
        </span>
        <span className="font-mono-tabular rounded-full bg-black/35 px-2.5 py-0.5 text-[11px] font-bold">
          0.4s block
        </span>
      </div>
    );
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#34D399]/35 bg-[#022C22]/60 px-4 py-2.5 text-xs text-[#D1FAE5]">
      <span className="inline-flex items-center gap-1.5 font-semibold">
        <ShieldCheck className="h-3.5 w-3.5 text-[#34D399]" aria-hidden="true" />
        <span>Safe Urdu Guidance Ready</span>
      </span>
      <span className="font-mono-tabular font-bold">{beat.slipValue}</span>
    </div>
  );
}

export function StorySection() {
  const ref = useRef<HTMLElement>(null);
  const reduce = useReducedMotion();
  const [beatIndex, setBeatIndex] = useState(0);
  const { scrollYProgress } = useScroll({
    target: ref,
    offset: ["start start", "end end"],
  });

  useMotionValueEvent(scrollYProgress, "change", (v) => {
    const idx = Math.min(STORY_BEATS.length - 1, Math.max(0, Math.floor(v * STORY_BEATS.length)));
    if (idx !== beatIndex) setBeatIndex(idx);
  });

  const progress = useSpring(scrollYProgress, { stiffness: 200, damping: 30 });
  const beat = STORY_BEATS[beatIndex];

  return (
    <section
      id="story"
      ref={ref}
      aria-labelledby="story-heading"
      className="relative"
      style={{ height: `${STORY_BEATS.length * 80 + 20}svh` }}
    >
      <div
        className="sticky top-0 flex h-[100svh] flex-col justify-between overflow-hidden pt-20 pb-8 transition-colors duration-500"
        style={{ backgroundColor: beat.bg, color: beat.text }}
      >
        {/* Top jump pills */}
        <div className="editorial-gutter mx-auto flex w-full max-w-[1440px] flex-wrap items-center justify-between gap-3">
          <p className="text-xs font-bold uppercase tracking-[0.12em]" style={{ color: beat.muted }}>
            {beat.step}
          </p>
          <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Story steps">
            {STORY_BEATS.map((b, idx) => (
              <button
                key={b.step}
                type="button"
                role="tab"
                aria-selected={idx === beatIndex}
                onClick={() => setBeatIndex(idx)}
                className="press-tactile min-h-[34px] cursor-pointer rounded-full px-3 text-xs font-semibold transition-colors"
                style={{
                  backgroundColor: idx === beatIndex ? beat.accent : "rgba(128,128,128,0.16)",
                  color: idx === beatIndex ? "#FFFFFF" : beat.text,
                }}
              >
                {idx + 1}. {b.pillLabel}
              </button>
            ))}
          </div>
        </div>

        {/* Center split stage */}
        <div className="editorial-gutter mx-auto grid w-full max-w-[1440px] flex-1 items-center gap-8 py-4 lg:grid-cols-12 lg:gap-12">
          <div className="min-w-0 lg:col-span-6">
            <h2 id="story-heading" className="sr-only">
              How Sanad catches a clinic safety conflict
            </h2>
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={beatIndex}
                initial={reduce ? false : { opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                exit={reduce ? undefined : { opacity: 0, y: -14 }}
                transition={{ duration: 0.4, ease: EASE }}
              >
                <p
                  className="font-display text-[clamp(32px,4.8vw,72px)] leading-[0.98] font-bold tracking-[-0.035em]"
                  aria-live="polite"
                >
                  {beat.title}
                </p>
                <p
                  className="font-urdu mt-4 text-lg font-bold leading-[1.8] sm:text-2xl"
                  style={{ color: beat.isDanger ? "#FCA5A5" : beat.accent }}
                  dir="rtl"
                  lang="ur"
                >
                  {beat.urduTitle}
                </p>
                <p
                  className="mt-4 max-w-[44ch] text-base leading-relaxed sm:text-lg"
                  style={{ color: beat.muted }}
                >
                  {beat.body}
                </p>
              </motion.div>
            </AnimatePresence>
          </div>

          <div className="min-w-0 lg:col-span-6">
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={beatIndex}
                initial={reduce ? false : { opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                exit={reduce ? undefined : { opacity: 0, y: -12 }}
                transition={{ duration: 0.35, ease: EASE }}
                className="space-y-4 rounded-[20px] border p-5 sm:p-7"
                style={{
                  backgroundColor: beat.cardBg,
                  borderColor: beat.cardBorder,
                  color: beat.isDanger ? "#F9FAFB" : beat.text === "#ECFDF5" ? "#ECFDF5" : "#111316",
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className="inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs font-bold uppercase tracking-wide text-white"
                    style={{ backgroundColor: beat.accent }}
                  >
                    {beat.isDanger ? (
                      <AlertOctagon className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : beatIndex === 0 ? (
                      <Mic className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : beatIndex === 1 ? (
                      <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    <span>{beat.verdictTitle}</span>
                  </span>
                  <span className="text-xs font-medium opacity-75">{beat.quoteSpeaker}</span>
                </div>

                <BeatVisualArtifact beatIndex={beatIndex} beat={beat} />

                <div className="space-y-2 rounded-xl border border-current/15 bg-black/5 p-4">
                  <p className="font-urdu text-lg font-bold leading-[1.85]" dir="rtl" lang="ur">
                    {beat.quoteUrdu}
                  </p>
                  <p className="text-sm leading-snug opacity-85">{beat.quoteEn}</p>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="rounded-xl border border-current/15 p-3.5">
                    <span className="block text-[11px] font-semibold uppercase tracking-wider opacity-70">
                      {beat.slipLabel}
                    </span>
                    <span className="mt-1 block text-sm font-bold">{beat.slipValue}</span>
                  </div>
                  <div className="rounded-xl border border-current/15 p-3.5">
                    <span className="block text-[11px] font-semibold uppercase tracking-wider opacity-70">
                      Outcome
                    </span>
                    <span className="mt-1 inline-flex items-start gap-1.5 text-sm font-semibold">
                      {beatIndex === 3 ? (
                        <PhoneCall className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                      ) : (
                        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                      )}
                      <span>{beat.verdictNote}</span>
                    </span>
                  </div>
                </div>
              </motion.div>
            </AnimatePresence>
          </div>
        </div>

        {/* Bottom scroll hairline */}
        <div className="editorial-gutter mx-auto w-full max-w-[1440px]">
          <div className="h-1 w-full overflow-hidden rounded-full bg-current/15">
            <motion.div
              className="h-full origin-left rounded-full"
              style={{ scaleX: progress, backgroundColor: beat.accent }}
            />
          </div>
        </div>
      </div>
    </section>
  );
}
