"use client";

import { useEffect, useState } from "react";
import { HeroSection } from "@/components/home/HeroSection";
import { HomeHeader } from "@/components/home/HomeHeader";
import { LiveDemoSection } from "@/components/home/LiveDemoSection";
import { RulesAndClosing } from "@/components/home/RulesAndClosing";
import { SectorsSection } from "@/components/home/SectorsSection";
import { StorySection } from "@/components/home/StorySection";
import { api } from "@/lib/api";
import type { BrandConfig, PackSummary, SessionRecord } from "@/lib/types";

export default function HomePage() {
  const [brand, setBrand] = useState<BrandConfig | null>(null);
  const [packs, setPacks] = useState<PackSummary[]>([]);
  const [sessions, setSessions] = useState<SessionRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [b, p, s] = await Promise.all([
          api.getBrand(),
          api.listPacks(),
          api.listSessions(8),
        ]);
        if (!active) return;
        setBrand(b);
        setPacks(p);
        setSessions(s);
      } catch {
        if (active) {
          setLoadError("Unable to load sector portals right now. Please refresh to try again.");
        }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  return (
    <div id="top" className="min-h-screen overflow-x-clip bg-[#F3EFE6] text-[#111316]">
      <HomeHeader />
      <HeroSection />
      <main>
        {loadError && (
          <div
            role="alert"
            className="editorial-gutter mx-auto max-w-[1440px] bg-[#FEF2F2] py-3 text-sm font-medium text-[#991B1B]"
          >
            {loadError}
          </div>
        )}
        <StorySection />
        <LiveDemoSection />
        <SectorsSection packs={packs} loading={loading} />
        <RulesAndClosing brand={brand} packs={packs} sessions={sessions} />
      </main>
    </div>
  );
}
