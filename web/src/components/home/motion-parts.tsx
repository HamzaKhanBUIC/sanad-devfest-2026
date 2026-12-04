"use client";

import { AlertOctagon, PhoneCall, ShieldCheck } from "lucide-react";
import { motion, useInView, useReducedMotion } from "motion/react";
import { useRef, type ReactNode } from "react";

export const EASE = [0.22, 1, 0.36, 1] as const;

export function isArabicScript(text: string): boolean {
  return /[\u0600-\u06FF]/.test(text);
}

export function scrollToSection(id: string) {
  document.getElementById(id)?.scrollIntoView({ behavior: "smooth" });
}

export function Rise({
  children,
  i = 0,
  className = "",
}: {
  children: ReactNode;
  i?: number;
  className?: string;
}) {
  const reduce = useReducedMotion();
  return (
    <motion.div
      className={className}
      initial={reduce ? false : { opacity: 0, y: 20 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.12 }}
      transition={{ duration: 0.6, ease: EASE, delay: i * 0.06 }}
    >
      {children}
    </motion.div>
  );
}

/**
 * Slides headline lines up from behind a clean mask. Watches the parent container
 * because clipped children start offset outside the viewport box.
 */
export function MaskedLines({
  lines,
  className = "",
  delay = 0,
  onView = true,
  as = "h2",
  id,
}: {
  lines: ReactNode[];
  className?: string;
  delay?: number;
  onView?: boolean;
  as?: "h1" | "h2";
  id?: string;
}) {
  const reduce = useReducedMotion();
  const ref = useRef<HTMLHeadingElement>(null);
  const seen = useInView(ref, { once: true, amount: 0.2 });
  const show = !onView || seen;
  const Heading = as;

  return (
    <Heading className={className} id={id} ref={ref}>
      {lines.map((line, k) => (
        <span key={k} className="block overflow-hidden pb-[0.06em]">
          <motion.span
            className="block"
            initial={reduce ? false : { y: "105%" }}
            animate={show ? { y: 0 } : undefined}
            transition={{ duration: 0.7, ease: EASE, delay: delay + k * 0.07 }}
          >
            {line}
          </motion.span>
        </span>
      ))}
    </Heading>
  );
}

export function Soft({ children }: { children: ReactNode }) {
  return <span className="opacity-50">{children}</span>;
}

export function SanadMark({
  className = "h-7 w-7",
  outerColor = "#0C5E44",
  pulseColor = "#F04438",
}: {
  className?: string;
  outerColor?: string;
  pulseColor?: string;
}) {
  return (
    <svg viewBox="0 0 40 40" className={className} fill="none" aria-hidden="true">
      <rect x="3" y="3" width="34" height="34" rx="9" stroke={outerColor} strokeWidth="2.5" />
      <path
        d="M8 21h5l3-7 4 13 4-10 3 4h5"
        stroke={pulseColor}
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function MiniCitizenPhone({
  onDemoClick,
}: {
  onDemoClick?: () => void;
}) {
  return (
    <div
      className="relative flex w-full flex-col rounded-[36px] border-2 border-[#272D3B] bg-[#0B0E14] p-2.5 shadow-2xl"
      style={{ aspectRatio: "0.51" }}
      aria-label="Preview of citizen Urdu safety phone card"
    >
      <div className="flex flex-1 flex-col justify-between overflow-hidden rounded-[28px] bg-[#FAF9F5] p-3.5 text-[#111316]">
        {/* Phone Top Notch + Status */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between px-1 text-[10px] font-bold text-[#374151]">
            <span className="font-mono-tabular">11:16</span>
            <span className="h-2 w-12 rounded-full bg-[#111316]/15" aria-hidden="true" />
            <span className="inline-flex items-center gap-1 rounded-full bg-[#FEF2F2] px-2 py-0.5 text-[10px] text-[#991B1B]">
              <AlertOctagon className="h-2.5 w-2.5" aria-hidden="true" />
              <span>Blocked</span>
            </span>
          </div>

          <div className="rounded-2xl border border-[#FCA5A5] bg-[#FEF2F2] p-3 text-[#991B1B]">
            <p className="text-[10px] font-bold uppercase tracking-wider">STOP: Action Blocked</p>
            <p
              className="font-urdu mt-1 text-base font-bold leading-[1.75]"
              dir="rtl"
              lang="ur"
            >
              خطرہ! رکیں، دوہری دوا اور پینسلین الرجی
            </p>
            <p className="mt-1 text-[11px] leading-snug text-[#7F1D1D]">
              Augmentin and Calamox carry the same active ingredient. Do not take both.
            </p>
          </div>

          <div className="rounded-xl border border-[#E5E7EB] bg-white p-2.5">
            <p className="text-[10px] font-bold uppercase tracking-wide text-[#6B7280]">
              Spoken vs. Paper
            </p>
            <div className="mt-1.5 grid grid-cols-2 gap-1.5 text-[11px]">
              <div className="rounded-lg bg-[#F3F4F6] p-2">
                <span className="block text-[9px] text-[#6B7280]">Patient Said</span>
                <span className="font-bold text-[#111316]">Penicillin Allergy</span>
              </div>
              <div className="rounded-lg bg-[#FEF2F2] p-2 text-[#991B1B]">
                <span className="block text-[9px]">Written on Slip</span>
                <span className="font-bold">Calamox 625mg</span>
              </div>
            </div>
          </div>
        </div>

        {/* Bottom Phone Helpline & CTA */}
        <div className="space-y-2 pt-2">
          <div className="flex items-center justify-between gap-2 rounded-xl border border-[#D1FAE5] bg-[#ECFDF5] px-3 py-2 text-[11px] text-[#065F46]">
            <span className="inline-flex items-center gap-1.5 font-semibold">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              <span>DRAP Helpline</span>
            </span>
            <span className="font-mono-tabular inline-flex items-center gap-1 font-bold">
              <PhoneCall className="h-3 w-3" aria-hidden="true" />
              <span>0800-03727</span>
            </span>
          </div>

          {onDemoClick && (
            <button
              type="button"
              onClick={onDemoClick}
              className="press-tactile flex min-h-10 w-full cursor-pointer items-center justify-center rounded-xl bg-[#0C5E44] px-3 text-xs font-semibold text-white hover:bg-[#094A35]"
            >
              Try Live Demo Below
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
