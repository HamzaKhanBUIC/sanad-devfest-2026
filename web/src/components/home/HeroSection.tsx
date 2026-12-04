"use client";

import { AlertOctagon, ArrowDown, ArrowRight } from "lucide-react";
import { motion, useMotionValue, useReducedMotion, useSpring } from "motion/react";
import Link from "next/link";
import type { PointerEvent } from "react";
import { EASE, MiniCitizenPhone, scrollToSection } from "./motion-parts";

const HEADLINE_LINES = ["Hear the slip.", "Stop the harm."];

function WaterlineHeadline({
  className,
  top,
  isHiddenCopy = false,
}: {
  className: string;
  top: string;
  isHiddenCopy?: boolean;
}) {
  const reduce = useReducedMotion();
  const Tag = isHiddenCopy ? "p" : "h1";

  return (
    <Tag
      className={`editorial-gutter font-display pointer-events-none absolute inset-x-0 mx-auto max-w-[1440px] text-[length:var(--hs)] leading-[0.9] font-extrabold tracking-[-0.04em] ${className}`}
      style={{ top }}
    >
      {!isHiddenCopy && <span className="sr-only">Sanad: </span>}
      {HEADLINE_LINES.map((line, i) => (
        <span key={line} className="block overflow-hidden pb-[0.05em]">
          <motion.span
            className="block"
            initial={reduce ? false : { y: "105%" }}
            animate={{ y: 0 }}
            transition={{ duration: 0.85, ease: EASE, delay: 0.12 + i * 0.1 }}
          >
            {line}
          </motion.span>
        </span>
      ))}
    </Tag>
  );
}

function InteractiveHeroPhone() {
  const reduce = useReducedMotion();
  const rx = useMotionValue(0);
  const ry = useMotionValue(0);
  const sx = useSpring(rx, { stiffness: 120, damping: 18 });
  const sy = useSpring(ry, { stiffness: 120, damping: 18 });

  function handlePointerMove(e: PointerEvent<HTMLDivElement>) {
    if (reduce || e.pointerType !== "mouse") return;
    const rect = e.currentTarget.getBoundingClientRect();
    ry.set(((e.clientX - rect.left) / rect.width - 0.5) * 14);
    rx.set(-((e.clientY - rect.top) / rect.height - 0.5) * 10);
  }

  return (
    <div
      className="absolute top-[calc(var(--seam)-var(--ph-hero)*0.56)] right-[var(--gutter)] z-20 hidden w-[clamp(240px,22vw,310px)] md:block"
      style={{ perspective: 1200 }}
      onPointerMove={handlePointerMove}
      onPointerLeave={() => {
        rx.set(0);
        ry.set(0);
      }}
    >
      <motion.div
        style={{ rotateX: sx, rotateY: sy }}
        initial={reduce ? false : { opacity: 0, y: 36 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.85, ease: EASE, delay: 0.4 }}
      >
        <MiniCitizenPhone onDemoClick={() => scrollToSection("demo")} />
      </motion.div>
    </div>
  );
}

export function HeroSection() {
  const reduce = useReducedMotion();

  return (
    <header className="hero-waterline relative isolate flex min-h-[max(92svh,640px)] flex-col overflow-hidden md:h-[100svh] md:max-h-[960px]">
      {/* Upper daylight field: warm archival paper */}
      <div
        className="absolute inset-x-0 top-0 -z-10 h-[var(--seam)] bg-[#F3EFE6]"
        aria-hidden="true"
      />
      {/* Lower night field: deep charcoal ink with subtle top seam edge */}
      <div
        className="absolute inset-x-0 top-[var(--seam)] bottom-0 -z-10 border-t border-white/10 bg-[#0D1117]"
        aria-hidden="true"
      />

      {/* Top daylight caption under fixed nav */}
      <div className="editorial-gutter relative z-10 mx-auto w-full max-w-[1440px] pt-20 sm:pt-24">
        <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#4B5563]">
          Counter safety platform for clinics, banks, and work sites. Free Urdu receipt for every citizen.
        </p>
      </div>

      {/* Upper clipped copy (daylight paper -> deep ink) */}
      <div className="pointer-events-none absolute inset-x-0 top-0 h-[var(--seam)] overflow-hidden">
        <WaterlineHeadline
          className="text-[#111316]"
          top="calc(100% - var(--hs) * 1.15)"
        />
      </div>

      {/* Lower clipped copy (night ink -> crimson alert) */}
      <div
        className="pointer-events-none absolute inset-x-0 top-[var(--seam)] bottom-0 overflow-hidden"
        aria-hidden="true"
      >
        <WaterlineHeadline
          className="text-[#F04438]"
          top="calc(var(--hs) * -1.15)"
          isHiddenCopy
        />
      </div>

      {/* Bottom night copy & primary actions */}
      <div className="editorial-gutter relative z-10 mx-auto mt-auto w-full max-w-[1440px] pb-7 md:pb-12">
        <motion.div
          className="max-w-[46ch]"
          initial={reduce ? false : { opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, ease: EASE, delay: 0.45 }}
        >
          <p
            className="font-urdu text-lg font-bold leading-[1.85] text-[#6EE7B7] sm:text-xl"
            dir="rtl"
            lang="ur"
          >
            آواز اور کاغذ کی فوری تصدیق، ہر شہری کا تحفظ
          </p>
          <p className="mt-2 text-base leading-relaxed text-[#E5E7EB] sm:text-lg">
            Staff at clinics, banks, and plant sites run Sanad right at the counter. It listens to
            spoken Urdu and English, checks the paper slip, blocks dangerous mistakes on the desk,
            and hands the citizen a free verified Urdu receipt on their phone.
          </p>

          <div className="mt-5 flex flex-wrap items-center gap-3 sm:mt-6">
            <button
              type="button"
              onClick={() => scrollToSection("demo")}
              className="press-tactile inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-full bg-[#F4F4F5] px-6 text-sm font-semibold text-[#0D1117] hover:bg-white"
            >
              <ArrowDown className="h-4 w-4" aria-hidden="true" />
              <span>Watch live demo</span>
            </button>
            <Link
              href="/portal/healthcare-pk"
              className="press-tactile inline-flex min-h-[44px] items-center gap-2 rounded-full border-2 border-white/45 px-6 text-sm font-semibold text-white hover:border-white hover:bg-white/10"
            >
              <span>Open Clinic Portal</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>

          {/* Mobile-only compact live case preview */}
          <div className="mt-5 flex items-center justify-between gap-3 rounded-xl border border-[#7F1D1D] bg-[#2D1014] px-3.5 py-2.5 text-xs text-[#FEE2E2] md:hidden">
            <span className="inline-flex items-center gap-2 font-semibold">
              <AlertOctagon className="h-4 w-4 shrink-0 text-[#F87171]" aria-hidden="true" />
              <span>Clinic Catch: Augmentin + Calamox stopped</span>
            </span>
            <button
              type="button"
              onClick={() => scrollToSection("demo")}
              className="shrink-0 font-bold text-white underline underline-offset-2"
            >
              Inspect
            </button>
          </div>
        </motion.div>
      </div>

      <InteractiveHeroPhone />
    </header>
  );
}
