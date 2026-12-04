"use client";

import { useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Moon, PlusCircle, ShieldCheck, Sun } from "lucide-react";
import type { BrandConfig, ReadyzStatus } from "@/lib/types";

interface NavbarProps {
  brand: BrandConfig | null;
  readyz: ReadyzStatus | null;
  daylight: boolean;
  onToggleDaylight: () => void;
}

const NAV_ITEMS = [
  { href: "/", label: "Home", icon: null },
  { href: "/studio", label: "Add Sector", icon: PlusCircle },
] as const;

export function Navbar({
  brand,
  readyz,
  daylight,
  onToggleDaylight,
}: NavbarProps) {
  const pathname = usePathname();
  void readyz;

  useEffect(() => {
    document.documentElement.setAttribute(
      "data-theme",
      daylight ? "dark" : "light"
    );
  }, [daylight]);

  const isDarkMode = daylight;

  return (
    <header className="sticky top-0 z-40 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-3 gap-y-2 px-4 py-2.5 sm:h-16 sm:flex-nowrap sm:justify-start sm:gap-4 sm:px-6 sm:py-0">
        <div className="order-1 flex min-w-0 items-center gap-3 sm:gap-4">
          <Link
            href="/"
            className="btn-tactile flex min-h-[40px] shrink-0 items-center gap-2 rounded-md py-1 pr-1 sm:min-h-0"
          >
            <span className="flex h-7 w-7 items-center justify-center rounded-md bg-[var(--text-primary)] text-[var(--bg-surface)]">
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            </span>
            <span className="text-[15px] font-bold tracking-tight text-[var(--text-primary)]">
              {brand?.name || "Sanad"}
            </span>
            <span
              className="font-urdu text-sm font-semibold leading-[1.9] text-[var(--text-secondary)]"
              lang="ur"
              dir="rtl"
            >
              {brand?.urdu_name || "سند"}
            </span>
          </Link>

          <span
            aria-hidden="true"
            className="hidden h-5 w-px bg-[var(--border-subtle)] sm:block"
          />
        </div>

        <nav
          aria-label="Primary navigation"
          className="order-3 flex w-full items-center gap-1 border-t border-[var(--border-subtle)] pt-2 sm:order-2 sm:w-auto sm:border-t-0 sm:pt-0"
        >
          {NAV_ITEMS.map((item) => {
            const active =
              item.href === "/"
                ? pathname === "/" || pathname.startsWith("/portal")
                : pathname === item.href || pathname.startsWith(`${item.href}/`);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={`btn-tactile inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-md px-3 text-xs font-medium whitespace-nowrap sm:h-9 sm:min-h-[36px] sm:flex-none sm:justify-start sm:text-[13px] ${
                  active
                    ? "bg-[var(--bg-elevated)] font-semibold text-[var(--text-primary)]"
                    : "text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
                }`}
              >
                {Icon && <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="order-2 flex shrink-0 items-center sm:order-3 sm:ml-auto">
          <button
            type="button"
            onClick={onToggleDaylight}
            aria-pressed={isDarkMode}
            aria-label={
              isDarkMode ? "Switch to light mode" : "Switch to dark mode"
            }
            className="btn-tactile inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-xs font-medium whitespace-nowrap text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] sm:h-9 sm:min-h-[36px]"
          >
            {isDarkMode ? (
              <>
                <Sun className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Light Mode</span>
              </>
            ) : (
              <>
                <Moon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Dark Mode</span>
              </>
            )}
          </button>
        </div>
      </div>
    </header>
  );
}
