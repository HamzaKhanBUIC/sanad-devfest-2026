"use client";

import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { SanadMark, scrollToSection } from "./motion-parts";

const NAV_ITEMS = [
  { id: "story", label: "The Story" },
  { id: "demo", label: "Live Demo" },
  { id: "sectors", label: "Sectors" },
  { id: "rules", label: "Rules" },
] as const;

export function HomeHeader() {
  const [solid, setSolid] = useState(false);

  useEffect(() => {
    const onScroll = () => setSolid(window.scrollY > 40);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <header
      className={`fixed inset-x-0 top-0 z-40 transition-colors duration-300 ${
        solid
          ? "border-b border-white/10 bg-[#0D1117] text-[#F4F4F5]"
          : "bg-transparent text-[#111316]"
      }`}
    >
      <div className="editorial-gutter mx-auto flex max-w-[1440px] flex-nowrap items-center justify-between gap-2 py-3">
        <Link
          href="/"
          className="inline-flex min-h-[40px] shrink-0 items-center gap-2 text-base font-bold tracking-tight sm:gap-2.5 sm:text-lg"
        >
          <SanadMark
            className="h-6 w-6 shrink-0 sm:h-7 sm:w-7"
            outerColor={solid ? "#34D399" : "#0C5E44"}
            pulseColor="#F04438"
          />
          <span>Sanad</span>
          <span
            className={`font-urdu hidden text-base font-bold sm:inline ${
              solid ? "text-white/75" : "text-[#4B5563]"
            }`}
            lang="ur"
            dir="rtl"
          >
            سند
          </span>
        </Link>

        <nav aria-label="Sections" className="hidden items-center gap-1 md:flex">
          {NAV_ITEMS.map((item) => (
            <a
              key={item.id}
              href={`#${item.id}`}
              onClick={(e) => {
                e.preventDefault();
                scrollToSection(item.id);
              }}
              className={`press-tactile inline-flex min-h-[40px] items-center rounded-lg px-3.5 text-sm font-medium transition-colors ${
                solid
                  ? "text-white/75 hover:bg-white/10 hover:text-white"
                  : "text-[#374151] hover:bg-black/5 hover:text-[#111316]"
              }`}
            >
              {item.label}
            </a>
          ))}
        </nav>

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          <Link
            href="/studio"
            className={`press-tactile inline-flex min-h-[40px] items-center rounded-full border px-3 text-xs font-semibold whitespace-nowrap transition-colors sm:px-4 sm:text-sm ${
              solid
                ? "border-white/20 text-white hover:bg-white/10"
                : "border-[#111316]/25 text-[#111316] hover:bg-black/5"
            }`}
          >
            Add Sector
          </Link>
          <Link
            href="/portal/healthcare-pk"
            className="press-tactile inline-flex min-h-[40px] items-center gap-1 rounded-full bg-[#0C5E44] px-3 text-xs font-semibold text-white whitespace-nowrap hover:bg-[#094A35] sm:gap-1.5 sm:px-4 sm:text-sm"
          >
            <span>Open Portal</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
      </div>
    </header>
  );
}
