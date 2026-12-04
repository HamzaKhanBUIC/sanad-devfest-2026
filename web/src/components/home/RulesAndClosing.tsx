"use client";

import {
  AlertOctagon,
  ArrowRight,
  ArrowUp,
  CheckCircle2,
  ExternalLink,
  FileCheck2,
  ShieldAlert,
} from "lucide-react";
import Link from "next/link";
import { resolvePortalConfig } from "@/lib/portal-themes";
import type { BrandConfig, PackSummary, SessionRecord } from "@/lib/types";
import { MaskedLines, Rise, SanadMark, scrollToSection, Soft } from "./motion-parts";

const HARD_RULES = [
  {
    trigger: "Penicillin allergy or duplicate ingredient",
    action: "Stop dispensing immediately and alert the pharmacist",
    authority: "Drug Regulatory Authority of Pakistan (DRAP)",
  },
  {
    trigger: "Caller asks for an OTP, PIN, or hides a fee",
    action: "Hide numbers on screen and block verbal approval",
    authority: "State Bank of Pakistan Consumer Desk",
  },
  {
    trigger: "Live DC solar line without a lockout padlock",
    action: "Halt site work until power isolation checks out",
    authority: "Industrial Lockout-Tagout Safety Rule",
  },
  {
    trigger: "Electricity cut without 15-day written notice",
    action: "Flag unlawful shutoff and prepare NEPRA report",
    authority: "NEPRA Consumer Service Manual",
  },
] as const;

const AUTHORITIES = [
  {
    name: "DRAP",
    helpline: "0800-03727",
    claim: "Reports unsafe prescriptions, duplicate brands, and counterfeit medicine across Pakistan.",
    url: "https://www.dra.gov.pk/",
  },
  {
    name: "State Bank of Pakistan",
    helpline: "111-727-273",
    claim: "Protects bank customers from hidden fees and enforces branch cooling-off rules.",
    url: "https://www.sbp.org.pk/",
  },
  {
    name: "NCCIA Cybercrime",
    helpline: "1799",
    claim: "Pakistan's national helpline for bank impersonation, OTP theft, and online fraud.",
    url: "https://www.nr3c.gov.pk/",
  },
  {
    name: "NEPRA",
    helpline: "0800-63772",
    claim: "Handles unlawful electricity disconnection threats and contested detection bills.",
    url: "https://nepra.org.pk/",
  },
  {
    name: "PTA",
    helpline: "0800-55055",
    claim: "Resolves unauthorized SIM registrations and unapproved balance deductions.",
    url: "https://www.pta.gov.pk/",
  },
  {
    name: "Rescue Service",
    helpline: "1122",
    claim: "Direct medical, fire, and industrial trauma response.",
    url: "https://www.rescue.gov.pk/",
  },
] as const;

function StatusPill({ status }: { status: string }) {
  if (status === "hard_veto") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-[#FEF2F2] px-2.5 py-0.5 text-[11px] font-bold text-[#991B1B]">
        <AlertOctagon className="h-3 w-3" aria-hidden="true" />
        <span>Action Blocked</span>
      </span>
    );
  }
  if (status === "requires_human_review" || status === "warning") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-[#FFFBEB] px-2.5 py-0.5 text-[11px] font-bold text-[#92400E]">
        <ShieldAlert className="h-3 w-3" aria-hidden="true" />
        <span>Needs Review</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-[#ECFDF5] px-2.5 py-0.5 text-[11px] font-bold text-[#065F46]">
      <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
      <span>Verified</span>
    </span>
  );
}

function sectorNameForSession(packId: string, packs: PackSummary[]): string {
  const match = packs.find((p) => p.pack_id === packId);
  if (match) return resolvePortalConfig(match).portalTitle;
  return packId;
}

export function RulesAndClosing({
  brand,
  packs,
  sessions,
}: {
  brand: BrandConfig | null;
  packs: PackSummary[];
  sessions: SessionRecord[];
}) {
  return (
    <>
      {/* Chapter: Hard Safety Rules */}
      <section
        id="rules"
        aria-labelledby="rules-heading"
        className="bg-[#0B0D10] py-[clamp(72px,10vw,150px)] text-[#F4F4F5]"
      >
        <div className="editorial-gutter mx-auto max-w-[1440px]">
          <div className="grid gap-8 lg:grid-cols-12">
            <MaskedLines
              id="rules-heading"
              as="h2"
              className="font-display text-[clamp(34px,4.8vw,78px)] leading-[0.96] font-bold tracking-[-0.035em] lg:col-span-8"
              lines={["Written rules decide.", <Soft key="s">Not guesses.</Soft>]}
            />
            <Rise i={1} className="self-end lg:col-span-4">
              <p className="max-w-[32ch] text-base leading-relaxed text-white/70 sm:text-lg">
                Dangerous contradictions trigger an immediate stop. People should never wait on a
                guess when health or savings are at risk.
              </p>
            </Rise>
          </div>

          <div className="mt-12 grid gap-4 md:grid-cols-2">
            {HARD_RULES.map((rule, idx) => (
              <Rise key={rule.trigger} i={idx % 2}>
                <div className="h-full rounded-[20px] border border-white/10 bg-[#141820] p-6 sm:p-8">
                  <p className="font-display text-xl leading-snug font-bold tracking-tight text-white sm:text-2xl">
                    {rule.trigger}
                  </p>
                  <p className="mt-3 text-base font-medium text-[#FCA5A5]">{rule.action}</p>
                  <p className="mt-5 text-xs font-semibold uppercase tracking-wider text-white/50">
                    {rule.authority}
                  </p>
                </div>
              </Rise>
            ))}
          </div>
        </div>
      </section>

      {/* Chapter: Official Authorities Directory */}
      <section
        id="authorities"
        aria-labelledby="authorities-heading"
        className="bg-[#F4C430] py-[clamp(72px,9vw,130px)] text-[#111316]"
      >
        <div className="editorial-gutter mx-auto grid max-w-[1440px] grid-cols-1 gap-10 lg:grid-cols-12 lg:gap-8">
          <div className="lg:col-span-5">
            <MaskedLines
              id="authorities-heading"
              as="h2"
              className="font-display text-[clamp(34px,4.4vw,68px)] leading-[0.98] font-bold tracking-[-0.035em]"
              lines={["Every warning names", <Soft key="s">who backs it.</Soft>]}
            />
            <Rise i={1}>
              <p className="mt-5 max-w-[40ch] text-base leading-relaxed text-[#1F2937] sm:text-lg">
                When Sanad halts a prescription or a transaction, the citizen gets the exact
                Pakistani regulator and helpline to call.
              </p>
            </Rise>
          </div>

          <Rise i={2} className="lg:col-span-7">
            <ul className="border-b-2 border-[#111316]">
              {AUTHORITIES.map((auth) => (
                <li key={auth.name} className="border-t-2 border-[#111316]">
                  <a
                    href={auth.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="group grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-5 gap-y-1 py-4 transition-colors hover:bg-black/5 sm:grid-cols-[200px_minmax(0,1fr)_auto] sm:px-2"
                  >
                    <div>
                      <span className="font-display block text-lg font-bold leading-tight">
                        {auth.name}
                      </span>
                      <span className="font-mono-tabular text-xs font-bold text-[#111316]/75">
                        {auth.helpline}
                      </span>
                    </div>
                    <ExternalLink
                      className="mt-1 h-4 w-4 shrink-0 transition-transform group-hover:translate-x-0.5 sm:order-last"
                      aria-hidden="true"
                    />
                    <span className="col-span-2 text-sm leading-snug text-[#1F2937] sm:col-span-1 sm:text-base">
                      {auth.claim}
                    </span>
                  </a>
                </li>
              ))}
            </ul>
          </Rise>
        </div>
      </section>

      {/* Compact Recent Live Checks */}
      {sessions.length > 0 && (
        <section
          aria-labelledby="recent-heading"
          className="bg-[#EAE6DE] py-14 text-[#111316]"
        >
          <div className="editorial-gutter mx-auto max-w-[1440px]">
            <div className="flex flex-wrap items-end justify-between gap-2">
              <div>
                <h2 id="recent-heading" className="font-display text-2xl font-bold tracking-tight">
                  Recent Live Checks
                </h2>
                <p className="text-sm text-[#4B5563]">
                  Open any recent check or view its Urdu citizen phone card.
                </p>
              </div>
              <Link
                href="/portal/healthcare-pk"
                className="text-sm font-bold text-[#0C5E44] underline-offset-4 hover:underline"
              >
                Open Clinic Desk
              </Link>
            </div>

            <div className="mt-5 grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
              {sessions.slice(0, 6).map((s) => (
                <div
                  key={s.session_id}
                  className="flex flex-col justify-between gap-3 rounded-2xl border border-[#111316]/12 bg-white p-4"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-xs font-semibold text-[#4B5563]">
                        {sectorNameForSession(s.pack_id, packs)}
                      </span>
                      <StatusPill status={s.status} />
                    </div>
                    <p className="line-clamp-2 text-sm font-bold text-[#111316]">{s.title}</p>
                  </div>

                  <div className="flex items-center gap-2 pt-1">
                    <Link
                      href={`/session/${s.session_id}`}
                      className="press-tactile inline-flex min-h-[38px] flex-1 items-center justify-center rounded-lg border border-[#111316]/20 px-3 text-xs font-semibold text-[#111316] hover:bg-[#F3EFE6]"
                    >
                      Open Check
                    </Link>
                    <Link
                      href={`/card/${s.session_id}`}
                      className="press-tactile inline-flex min-h-[38px] items-center justify-center gap-1 rounded-lg bg-[#ECFDF5] px-3 text-xs font-bold text-[#065F46] hover:bg-[#D1FAE5]"
                    >
                      <FileCheck2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Urdu Card</span>
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Editorial Closing & Dual Clickable Helpline Footer */}
      <footer className="bg-[#0D1117] text-[#F4F4F5]">
        <div className="editorial-gutter mx-auto flex max-w-[1440px] flex-col py-14 sm:py-20">
          <div className="flex flex-col justify-between gap-6 border-b border-white/10 pb-12 md:flex-row md:items-end">
            <div>
              <MaskedLines
                as="h2"
                className="font-display text-[clamp(44px,8vw,132px)] leading-[0.92] font-bold tracking-[-0.045em]"
                lines={["Try any portal.", <Soft key="y">PIN is 1234.</Soft>]}
              />
              <div className="mt-8 flex flex-wrap items-center gap-3">
                <Link
                  href="/portal/healthcare-pk"
                  className="press-tactile inline-flex min-h-[46px] items-center gap-2 rounded-full bg-[#10B981] px-6 text-sm font-bold text-[#052E16] hover:bg-[#34D399]"
                >
                  <span>Open Clinic Portal</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
                <Link
                  href="/studio"
                  className="press-tactile inline-flex min-h-[46px] items-center rounded-full border border-white/25 px-6 text-sm font-semibold text-white hover:bg-white/10"
                >
                  Add a New Sector
                </Link>
                <Link
                  href="/eval"
                  className="inline-flex min-h-[46px] items-center px-3 text-sm text-white/60 underline-offset-4 hover:text-white hover:underline"
                >
                  Technical Benchmarks
                </Link>
              </div>
            </div>

            <button
              type="button"
              onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
              className="press-tactile inline-flex min-h-[42px] cursor-pointer items-center gap-2 self-start rounded-full border border-white/20 px-4 text-xs font-semibold text-white/80 hover:bg-white/10"
            >
              <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Back to top</span>
            </button>
          </div>

          {/* Giant 2-Column Clickable Helplines */}
          <div className="mt-12 rounded-[24px] bg-[#B91C1C] p-6 text-white sm:p-10">
            <p className="text-xs font-bold uppercase tracking-wider text-white/80">
              Pakistan Emergency and Cybercrime Helplines
            </p>
            <div className="mt-4 grid grid-cols-1 gap-6 sm:grid-cols-2">
              <a
                href="tel:1122"
                className="group block rounded-2xl border border-white/20 bg-black/15 p-5 transition-colors hover:bg-black/25"
              >
                <span className="block text-xs font-bold uppercase tracking-wider text-white/80">
                  Medical or Site Emergency
                </span>
                <span className="font-display mt-1 block text-[clamp(40px,6vw,78px)] leading-none font-extrabold tracking-tight group-hover:underline">
                  1122
                </span>
              </a>
              <a
                href="tel:1799"
                className="group block rounded-2xl border border-white/20 bg-black/15 p-5 transition-colors hover:bg-black/25"
              >
                <span className="block text-xs font-bold uppercase tracking-wider text-white/80">
                  NCCIA Cybercrime and OTP Fraud
                </span>
                <span className="font-display mt-1 block text-[clamp(40px,6vw,78px)] leading-none font-extrabold tracking-tight group-hover:underline">
                  1799
                </span>
              </a>
            </div>
          </div>

          <div className="mt-10 flex flex-col justify-between gap-3 text-xs text-white/55 sm:flex-row sm:items-center">
            <div className="flex items-center gap-2">
              <SanadMark className="h-5 w-5" outerColor="#34D399" pulseColor="#F04438" />
              <span>{brand?.name || "Sanad"} (سند): Bilingual Voice and Paper Safety Checks</span>
            </div>
            <button
              type="button"
              onClick={() => scrollToSection("demo")}
              className="cursor-pointer text-left text-white/60 underline-offset-4 hover:text-white hover:underline"
            >
              Jump back to Live Demo
            </button>
          </div>
        </div>
      </footer>
    </>
  );
}
