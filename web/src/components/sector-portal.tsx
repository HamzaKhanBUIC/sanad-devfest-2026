"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type CSSProperties,
} from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertOctagon,
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  FileCheck2,
  KeyRound,
  Loader2,
  LogIn,
  LogOut,
  Mic,
  Play,
  Plus,
  Shield,
  ShieldCheck,
  UserCheck,
  Zap,
} from "lucide-react";
import { SessionWorkspace } from "@/components/session-console";
import { api } from "@/lib/api";
import {
  resolvePortalConfig,
  type PortalScenario,
  type PortalThemeConfig,
} from "@/lib/portal-themes";
import type {
  AuditEvent,
  BrandConfig,
  IndustryPack,
  PackSummary,
  ReadyzStatus,
  SessionRecord,
} from "@/lib/types";

interface PortalAuthState {
  username: string;
  password: string;
  displayName: string;
  roleTitle: string;
  signedInAt: number;
}

function isHexDark(hex: string): boolean {
  const cleaned = hex.replace("#", "").trim();
  if (cleaned.length !== 6) return false;
  const r = parseInt(cleaned.slice(0, 2), 16);
  const g = parseInt(cleaned.slice(2, 4), 16);
  const b = parseInt(cleaned.slice(4, 6), 16);
  if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return false;
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return lum < 0.45;
}

function getStatusPillStyle(status: SessionRecord["status"], darkContext: boolean) {
  if (status === "hard_veto") {
    return {
      label: "Blocked",
      bg: darkContext ? "#7F1D1D" : "#FEE2E2",
      text: darkContext ? "#FECACA" : "#991B1B",
      Icon: AlertOctagon,
    };
  }
  if (status === "requires_human_review" || status === "warning") {
    return {
      label: "Review",
      bg: darkContext ? "#78350F" : "#FEF3C7",
      text: darkContext ? "#FDE68A" : "#92400E",
      Icon: AlertTriangle,
    };
  }
  return {
    label: "Safe",
    bg: darkContext ? "#064E3B" : "#D1FAE5",
    text: darkContext ? "#A7F3D0" : "#065F46",
    Icon: CheckCircle2,
  };
}

export function SectorPortal({ packId }: { packId: string }) {
  const router = useRouter();

  const [brand, setBrand] = useState<BrandConfig | null>(null);
  const [readyz, setReadyz] = useState<ReadyzStatus | null>(null);
  const [pack, setPack] = useState<IndustryPack | null>(null);
  const [allPacks, setAllPacks] = useState<PackSummary[]>([]);
  const [portalSessions, setPortalSessions] = useState<SessionRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Operator Sign-In State (persisted per sector in sessionStorage)
  const [auth, setAuth] = useState<PortalAuthState | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [usernameInput, setUsernameInput] = useState("");
  const [passwordInput, setPasswordInput] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  // Active Check & Sample Case State
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [activeInitialSession, setActiveInitialSession] = useState<SessionRecord | null>(null);
  const [activeInitialEvents, setActiveInitialEvents] = useState<AuditEvent[]>([]);
  const [runningScenarioId, setRunningScenarioId] = useState<string | null>(null);
  const [scenarioProgress, setScenarioProgress] = useState<string | null>(null);
  const [creatingSession, setCreatingSession] = useState(false);
  const [portalError, setPortalError] = useState<string | null>(null);

  const authStorageKey = `sanad_portal_auth_${packId}`;

  const refreshPortalSessions = useCallback(async () => {
    const sessions = await api.listSessions(25);
    const filtered = sessions.filter((s) => s.pack_id === packId);
    setPortalSessions(filtered);
    return filtered;
  }, [packId]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError(null);
    Promise.all([
      api.getBrand(),
      api.getReadyz(),
      api.getPack(packId),
      api.listPacks(),
      api.listSessions(25),
    ])
      .then(([b, r, p, packs, sessions]) => {
        if (!active) return;
        setBrand(b);
        setReadyz(r);
        setPack(p);
        setAllPacks(packs);
        setPortalSessions(sessions.filter((s) => s.pack_id === packId));
      })
      .catch((err) => {
        if (!active) return;
        setLoadError(
          err instanceof Error ? err.message : "Could not open this safety desk right now."
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [packId]);

  const theme: PortalThemeConfig | null = useMemo(
    () => (pack ? resolvePortalConfig(pack) : null),
    [pack]
  );

  useEffect(() => {
    if (!theme) return;
    setUsernameInput((prev) => prev || theme.demoUsername);
    try {
      const raw = window.sessionStorage.getItem(authStorageKey);
      if (raw) {
        const parsed = JSON.parse(raw) as PortalAuthState;
        if (parsed && parsed.username && parsed.password) {
          setAuth(parsed);
        }
      }
    } catch {
      // ignore storage errors
    } finally {
      setAuthChecked(true);
    }
  }, [authStorageKey, theme]);

  useEffect(() => {
    if (!theme) return;
    document.documentElement.setAttribute(
      "data-theme",
      theme.isDarkSurface ? "dark" : "light"
    );
  }, [theme]);

  const completeSignIn = useCallback(
    (username: string, password: string) => {
      if (!theme) return;
      const cleanUser = username.trim();
      const cleanPass = password.trim();
      if (!cleanUser) {
        setAuthError("Please enter your username.");
        return;
      }
      if (cleanPass !== "1234" && cleanPass !== theme.demoPassword) {
        setAuthError(`Incorrect PIN. Please use the demo PIN "${theme.demoPassword}".`);
        return;
      }
      const nextAuth: PortalAuthState = {
        username: cleanUser,
        password: cleanPass,
        displayName:
          cleanUser.toLowerCase() === theme.demoUsername.toLowerCase()
            ? theme.demoDisplayName
            : cleanUser,
        roleTitle: theme.demoRoleTitle,
        signedInAt: Date.now(),
      };
      setAuth(nextAuth);
      setAuthError(null);
      try {
        window.sessionStorage.setItem(authStorageKey, JSON.stringify(nextAuth));
      } catch {
        // ignore storage errors
      }
    },
    [authStorageKey, theme]
  );

  const handleSignInSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    completeSignIn(usernameInput, passwordInput);
  };

  const handleQuickDemoSignIn = () => {
    if (!theme) return;
    setUsernameInput(theme.demoUsername);
    setPasswordInput(theme.demoPassword);
    completeSignIn(theme.demoUsername, theme.demoPassword);
  };

  const handleSignOut = () => {
    setAuth(null);
    setPasswordInput("");
    setAuthError(null);
    try {
      window.sessionStorage.removeItem(authStorageKey);
    } catch {
      // ignore
    }
  };

  const handleCreateBlankSession = async () => {
    if (!pack || !auth) return;
    setCreatingSession(true);
    setPortalError(null);
    try {
      const created = await api.createSession(
        pack.pack_id,
        pack.language_default,
        `${auth.displayName} (${auth.username})`
      );
      const evs = await api.getSessionEvents(created.session_id, 0);
      setActiveInitialSession(created);
      setActiveInitialEvents(evs);
      setActiveSessionId(created.session_id);
      await refreshPortalSessions();
    } catch {
      setPortalError("Could not start a new check right now. Please try again.");
    } finally {
      setCreatingSession(false);
    }
  };

  const handleRunScenario = async (scenario: PortalScenario) => {
    if (!pack || !auth) return;
    setRunningScenarioId(scenario.id);
    setPortalError(null);
    setScenarioProgress("Starting a new safety check...");

    try {
      const created = await api.createSession(
        pack.pack_id,
        pack.language_default,
        `${auth.displayName} (${auth.username})`
      );
      let latestSession: SessionRecord = created;

      if (scenario.mode === "replay") {
        setScenarioProgress("Running sample conversation, paper check, and safety review...");
        latestSession = await api.replayScenario(created.session_id);
      } else if (scenario.mode === "live_turns" && scenario.turns && scenario.turns.length > 0) {
        const turns = scenario.turns;
        for (let idx = 0; idx < turns.length; idx += 1) {
          const turn = turns[idx];
          setScenarioProgress(`Checking message ${idx + 1} of ${turns.length}...`);
          latestSession = await api.addTurn(created.session_id, {
            speaker: turn.speaker,
            text: turn.text,
            start_ms: typeof turn.start_ms === "number" ? turn.start_ms : idx * 3500,
            end_ms: typeof turn.end_ms === "number" ? turn.end_ms : idx * 3500 + 3000,
          });
        }
        if (!latestSession.accessible_summary) {
          setScenarioProgress("Preparing Urdu safety card...");
          const summary = await api
            .synthesizeAccessibility(created.session_id)
            .catch(() => null);
          if (summary) {
            latestSession = { ...latestSession, accessible_summary: summary };
          }
        }
      }

      setScenarioProgress("Opening check results...");
      const [evs, freshReadyz] = await Promise.all([
        api.getSessionEvents(created.session_id, 0),
        api.getReadyz().catch(() => readyz),
      ]);
      if (freshReadyz) setReadyz(freshReadyz);

      setActiveInitialSession(latestSession);
      setActiveInitialEvents(evs);
      setActiveSessionId(created.session_id);
      await refreshPortalSessions();
    } catch {
      setPortalError(`Could not run "${scenario.label}" right now. Please try again.`);
    } finally {
      setRunningScenarioId(null);
      setScenarioProgress(null);
    }
  };

  const handleSelectExistingSession = (sess: SessionRecord) => {
    setPortalError(null);
    setActiveInitialSession(sess);
    setActiveInitialEvents([]);
    setActiveSessionId(sess.session_id);
  };

  const handleActiveSessionUpdated = useCallback((updated: SessionRecord) => {
    setActiveInitialSession(updated);
    setPortalSessions((prev) => {
      const idx = prev.findIndex((s) => s.session_id === updated.session_id);
      if (idx === -1) return [updated, ...prev];
      const next = [...prev];
      next[idx] = updated;
      return next;
    });
  }, []);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#FAFAFA] p-6 text-slate-800">
        <div className="w-full max-w-sm rounded-lg border border-slate-200 bg-white p-6 text-center">
          <Loader2 className="mx-auto h-5 w-5 animate-spin text-slate-500" />
          <p className="mt-2 text-sm font-semibold">Opening safety desk...</p>
        </div>
      </div>
    );
  }

  if (loadError || !pack || !theme) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#FAFAFA] p-6 text-slate-900">
        <div className="w-full max-w-md space-y-3 rounded-lg border border-slate-300 bg-white p-6">
          <h1 className="text-lg font-bold text-red-700">Desk Not Found</h1>
          <p className="text-sm text-slate-600">
            We could not open this safety desk. Choose another sector from Home or create a new
            one.
          </p>
          <div className="flex flex-wrap items-center gap-2 pt-2">
            <Link
              href="/"
              className="btn-tactile inline-flex min-h-[40px] items-center rounded-md bg-slate-900 px-4 py-2 text-xs font-semibold text-white"
            >
              Go Home
            </Link>
            <Link
              href="/studio"
              className="btn-tactile inline-flex min-h-[40px] items-center rounded-md border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-800"
            >
              Add Sector
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const sidebarIsDark = isHexDark(theme.colors.sidebarBg);
  const sidebarBorder = sidebarIsDark ? "rgba(255, 255, 255, 0.12)" : theme.colors.border;
  const sidebarCardBg = sidebarIsDark ? "rgba(255, 255, 255, 0.04)" : theme.colors.surfaceBg;
  const sidebarActiveBg = sidebarIsDark ? "rgba(255, 255, 255, 0.12)" : theme.colors.accentTint;

  const primaryBtnStyle: CSSProperties = {
    ["--btn-bg" as string]: theme.colors.accentBg,
    ["--btn-hover" as string]: theme.colors.accentHover,
    backgroundColor: theme.colors.accentBg,
    color: theme.colors.accentText,
  };

  const activeSessionRecord =
    activeInitialSession && activeInitialSession.session_id === activeSessionId
      ? activeInitialSession
      : portalSessions.find((s) => s.session_id === activeSessionId) || null;

  const activeSessionPiiCount = (activeSessionRecord?.turns || []).reduce(
    (sum, t) => sum + (t.pii_masked_count || 0),
    0
  );

  // =========================================================================
  // SCREEN 1: SIGN-IN SCREEN
  // =========================================================================
  if (!authChecked || !auth) {
    return (
      <div
        data-theme={theme.isDarkSurface ? "dark" : "light"}
        className="flex min-h-screen flex-col transition-colors duration-150"
        style={{
          backgroundColor: theme.colors.canvasBg,
          color: theme.colors.textPrimary,
        }}
      >
        {/* Clean Sector Masthead */}
        <header
          className="border-b"
          style={{
            backgroundColor: theme.colors.surfaceBg,
            borderColor: theme.colors.border,
          }}
        >
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
            <div className="flex flex-wrap items-center gap-3">
              <Link
                href="/"
                className="btn-tactile inline-flex min-h-[40px] items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-semibold sm:min-h-[36px]"
                style={{
                  borderColor: theme.colors.border,
                  backgroundColor: theme.colors.canvasBg,
                  color: theme.colors.textPrimary,
                }}
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>Home</span>
              </Link>
              <div className="flex items-baseline gap-x-3 gap-y-0.5">
                <span className="inline-flex items-center gap-1.5 text-sm font-bold">
                  <ShieldCheck className="h-4 w-4" style={{ color: theme.colors.accentBg }} />
                  <span>{brand?.name || "Sanad"}</span>
                </span>
                <span
                  className="font-urdu text-xs font-semibold leading-[1.9]"
                  dir="rtl"
                  lang="ur"
                  style={{ color: theme.colors.accentTintText }}
                >
                  {brand?.urdu_name || "سند"}
                </span>
              </div>
            </div>

            <Link
              href="/studio"
              className="btn-tactile inline-flex min-h-[40px] items-center rounded-md border px-3 py-1.5 text-xs font-semibold sm:min-h-[36px]"
              style={{
                borderColor: theme.colors.border,
                backgroundColor: theme.colors.canvasBg,
                color: theme.colors.textSecondary,
              }}
            >
              Add Sector
            </Link>
          </div>
        </header>

        {/* Centered Sign-In Card */}
        <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col items-center justify-center px-4 py-8 sm:px-6">
          <div
            className="w-full max-w-lg overflow-hidden rounded-lg border"
            style={{
              backgroundColor: theme.colors.surfaceBg,
              borderColor: theme.colors.border,
            }}
          >
            {/* Sector Banner */}
            <div
              className="border-b px-6 py-5"
              style={{
                backgroundColor:
                  theme.layoutVariant === "banking" || theme.layoutVariant === "custom"
                    ? theme.colors.sidebarBg
                    : theme.colors.accentTint,
                borderColor: theme.colors.border,
                color:
                  theme.layoutVariant === "banking" || theme.layoutVariant === "custom"
                    ? theme.colors.sidebarText
                    : theme.colors.textPrimary,
              }}
            >
              <p
                className="text-[11px] font-bold uppercase tracking-wider"
                style={{
                  color:
                    theme.layoutVariant === "banking" || theme.layoutVariant === "custom"
                      ? theme.colors.sidebarMuted
                      : theme.colors.accentTintText,
                }}
              >
                {theme.institutionLabel}
              </p>
              <h1 className="mt-1 text-xl font-bold tracking-tight">{theme.portalTitle}</h1>
              <p
                className="font-urdu mt-1.5 text-right text-sm font-bold leading-[1.9]"
                dir="rtl"
                lang="ur"
                style={{
                  color:
                    theme.layoutVariant === "banking" || theme.layoutVariant === "custom"
                      ? theme.colors.sidebarText
                      : theme.colors.accentTintText,
                }}
              >
                {theme.urduTitle}
              </p>
              <p
                className="mt-2 text-xs leading-relaxed"
                style={{
                  color:
                    theme.layoutVariant === "banking" || theme.layoutVariant === "custom"
                      ? theme.colors.sidebarMuted
                      : theme.colors.textSecondary,
                }}
              >
                {theme.portalSubtitle}
              </p>
            </div>

            <div className="space-y-5 p-6">
              <div
                className="rounded-md border px-3.5 py-2.5 text-xs leading-relaxed"
                style={{
                  borderColor: theme.colors.border,
                  backgroundColor: theme.isDarkSurface ? "#181A20" : "#FAFAFA",
                  color: theme.colors.textSecondary,
                }}
              >
                <span className="font-bold" style={{ color: theme.colors.textPrimary }}>
                  Staff Counter Desk:
                </span>{" "}
                Operators run live checks here. Every check automatically issues a free Urdu Safety
                Receipt to the citizen&apos;s phone (no citizen sign-in needed).
              </div>

              {/* Demo Access Details */}
              <div
                className="rounded-md border p-3.5"
                style={{
                  borderColor: theme.colors.border,
                  backgroundColor: theme.colors.accentTint,
                }}
              >
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <span
                    className="inline-flex items-center gap-1.5 text-xs font-bold"
                    style={{ color: theme.colors.accentTintText }}
                  >
                    <KeyRound className="h-3.5 w-3.5" />
                    <span>Demo Access</span>
                  </span>
                  <span className="text-xs font-medium" style={{ color: theme.colors.textSecondary }}>
                    {theme.demoDisplayName}, {theme.demoRoleTitle}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div
                    className="rounded border px-3 py-2"
                    style={{
                      borderColor: theme.colors.border,
                      backgroundColor: theme.colors.surfaceBg,
                    }}
                  >
                    <span
                      className="block text-[11px] font-medium"
                      style={{ color: theme.colors.textMuted }}
                    >
                      Username
                    </span>
                    <span
                      className="font-mono-tabular text-sm font-bold"
                      style={{ color: theme.colors.textPrimary }}
                    >
                      {theme.demoUsername}
                    </span>
                  </div>
                  <div
                    className="rounded border px-3 py-2"
                    style={{
                      borderColor: theme.colors.border,
                      backgroundColor: theme.colors.surfaceBg,
                    }}
                  >
                    <span
                      className="block text-[11px] font-medium"
                      style={{ color: theme.colors.textMuted }}
                    >
                      PIN
                    </span>
                    <span
                      className="font-mono-tabular text-sm font-bold"
                      style={{ color: theme.colors.textPrimary }}
                    >
                      {theme.demoPassword}
                    </span>
                  </div>
                </div>
              </div>

              {/* Sign-In Form */}
              <form onSubmit={handleSignInSubmit} className="space-y-3.5">
                <div className="space-y-1">
                  <label
                    htmlFor="portal-username"
                    className="block text-xs font-semibold"
                    style={{ color: theme.colors.textPrimary }}
                  >
                    Username
                  </label>
                  <input
                    id="portal-username"
                    type="text"
                    autoComplete="username"
                    value={usernameInput}
                    onChange={(e) => setUsernameInput(e.target.value)}
                    placeholder={theme.demoUsername}
                    className="min-h-[42px] w-full rounded-md border px-3 py-2 text-sm focus:outline-none"
                    style={{
                      borderColor: theme.colors.border,
                      backgroundColor: theme.isDarkSurface ? "#121316" : "#FFFFFF",
                      color: theme.colors.textPrimary,
                    }}
                  />
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <label
                      htmlFor="portal-password"
                      className="block text-xs font-semibold"
                      style={{ color: theme.colors.textPrimary }}
                    >
                      PIN
                    </label>
                    <span className="text-xs" style={{ color: theme.colors.textMuted }}>
                      Demo PIN: {theme.demoPassword}
                    </span>
                  </div>
                  <div className="relative">
                    <input
                      id="portal-password"
                      type={showPassword ? "text" : "password"}
                      autoComplete="current-password"
                      value={passwordInput}
                      onChange={(e) => setPasswordInput(e.target.value)}
                      placeholder="Enter 1234"
                      className="min-h-[42px] w-full rounded-md border py-2 pr-10 pl-3 text-sm focus:outline-none"
                      style={{
                        borderColor: theme.colors.border,
                        backgroundColor: theme.isDarkSurface ? "#121316" : "#FFFFFF",
                        color: theme.colors.textPrimary,
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? "Hide PIN" : "Show PIN"}
                      className="absolute top-1/2 right-2.5 -translate-y-1/2 cursor-pointer p-1"
                      style={{ color: theme.colors.textMuted }}
                    >
                      {showPassword ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                </div>

                {authError && (
                  <div
                    role="alert"
                    className="rounded-md border px-3 py-2 text-xs font-medium"
                    style={{
                      borderColor: theme.isDarkSurface ? "#7F1D1D" : "#FCA5A5",
                      backgroundColor: theme.isDarkSurface ? "#261416" : "#FEF2F2",
                      color: theme.isDarkSurface ? "#FCA5A5" : "#991B1B",
                    }}
                  >
                    {authError}
                  </div>
                )}

                <div className="flex flex-col gap-2 pt-1 sm:flex-row">
                  <button
                    type="submit"
                    className="btn-tactile inline-flex min-h-[44px] flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-md bg-[var(--btn-bg)] px-4 py-2.5 text-xs font-bold hover:bg-[var(--btn-hover)]"
                    style={primaryBtnStyle}
                  >
                    <LogIn className="h-4 w-4" />
                    <span>Sign In</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleQuickDemoSignIn}
                    className="btn-tactile inline-flex min-h-[44px] flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-md border px-3 py-2.5 text-xs font-bold"
                    style={{
                      borderColor: theme.colors.accentBg,
                      backgroundColor: theme.colors.accentTint,
                      color: theme.colors.accentTintText,
                    }}
                  >
                    <Zap className="h-4 w-4" />
                    <span>
                      Quick Demo Sign-In ({theme.demoUsername} / {theme.demoPassword})
                    </span>
                  </button>
                </div>
              </form>
            </div>
          </div>

          {allPacks.length > 1 && (
            <div className="mt-6 flex flex-wrap items-center justify-center gap-2 text-xs">
              <span style={{ color: theme.colors.textMuted }}>Switch Sector:</span>
              {allPacks.map((p) => {
                const isCurrent = p.pack_id === pack.pack_id;
                return (
                  <Link
                    key={p.pack_id}
                    href={`/portal/${p.pack_id}`}
                    className="inline-flex min-h-[36px] items-center rounded-md border px-3 py-1 text-xs font-semibold transition-colors"
                    style={
                      isCurrent
                        ? {
                            borderColor: theme.colors.accentBg,
                            backgroundColor: theme.colors.accentTint,
                            color: theme.colors.accentTintText,
                          }
                        : {
                            borderColor: theme.colors.border,
                            backgroundColor: theme.colors.surfaceBg,
                            color: theme.colors.textSecondary,
                          }
                    }
                  >
                    {p.short_name || p.name}
                  </Link>
                );
              })}
            </div>
          )}
        </main>
      </div>
    );
  }

  // =========================================================================
  // SCREEN 2: SIGNED-IN SECTOR PORTAL
  // =========================================================================
  return (
    <div
      data-theme={theme.isDarkSurface ? "dark" : "light"}
      className="flex min-h-screen flex-col transition-colors duration-150"
      style={{
        backgroundColor: theme.colors.canvasBg,
        color: theme.colors.textPrimary,
      }}
    >
      {/* Portal Top Header (sticky on desktop, static on mobile so small screens scroll freely) */}
      <header
        className="z-40 border-b md:sticky md:top-0"
        style={{
          backgroundColor: theme.colors.surfaceBg,
          borderColor: theme.colors.border,
        }}
      >
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5">
          {/* Left: Sector Title + Urdu Subtitle + Portal Switcher */}
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2.5">
              <span
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md"
                style={{
                  backgroundColor: theme.colors.accentBg,
                  color: theme.colors.accentText,
                }}
              >
                <ShieldCheck className="h-4 w-4" />
              </span>
              <div className="min-w-0 leading-tight">
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
                  <span className="text-sm font-bold tracking-tight">{theme.portalTitle}</span>
                  <span
                    className="font-urdu hidden text-xs font-bold leading-[1.9] xl:inline"
                    dir="rtl"
                    lang="ur"
                    style={{ color: theme.colors.accentTintText }}
                  >
                    {theme.urduTitle}
                  </span>
                </div>
                <p className="text-[11px] font-medium" style={{ color: theme.colors.textMuted }}>
                  {theme.institutionLabel}
                </p>
              </div>
            </div>

            <div className="flex items-center">
              <label htmlFor="portal-switcher" className="sr-only">
                Switch sector
              </label>
              <select
                id="portal-switcher"
                value={pack.pack_id}
                onChange={(e) => {
                  if (e.target.value && e.target.value !== pack.pack_id) {
                    router.push(`/portal/${e.target.value}`);
                  }
                }}
                className="min-h-[40px] cursor-pointer rounded-md border px-3 py-1 text-xs font-semibold focus:outline-none md:min-h-[34px]"
                style={{
                  borderColor: theme.colors.border,
                  backgroundColor: theme.isDarkSurface ? "#121316" : theme.colors.canvasBg,
                  color: theme.colors.textPrimary,
                }}
              >
                {allPacks.map((p) => (
                  <option key={p.pack_id} value={p.pack_id}>
                    {p.short_name || p.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Right: Operator Pill + Sign Out + Home & Add Sector */}
          <div className="flex flex-wrap items-center gap-2">
            <div
              className="inline-flex flex-wrap items-center gap-2 rounded-md border px-2.5 py-1 text-xs"
              style={{
                borderColor: theme.colors.border,
                backgroundColor: theme.colors.accentTint,
                color: theme.colors.accentTintText,
              }}
            >
              <UserCheck className="h-3.5 w-3.5 shrink-0" />
              <span className="font-semibold">
                {auth.displayName} ({auth.username}, PIN {auth.password})
              </span>
              <button
                type="button"
                onClick={handleSignOut}
                className="btn-tactile ml-1 inline-flex min-h-[34px] cursor-pointer items-center gap-1 rounded border px-2.5 py-0.5 text-[11px] font-semibold"
                style={{
                  borderColor: theme.colors.border,
                  backgroundColor: theme.colors.surfaceBg,
                  color: theme.colors.textPrimary,
                }}
              >
                <LogOut className="h-3 w-3" />
                <span>Sign Out</span>
              </button>
            </div>

            <nav aria-label="Main navigation" className="flex flex-wrap items-center gap-1.5">
              <Link
                href="/"
                className="btn-tactile inline-flex min-h-[40px] items-center rounded-md border px-3 py-1 text-xs font-semibold transition-colors hover:underline md:min-h-[34px]"
                style={{
                  borderColor: theme.colors.border,
                  backgroundColor: theme.colors.canvasBg,
                  color: theme.colors.textSecondary,
                }}
              >
                Home
              </Link>
              <Link
                href="/studio"
                className="btn-tactile inline-flex min-h-[40px] items-center rounded-md border px-3 py-1 text-xs font-semibold transition-colors hover:underline md:min-h-[34px]"
                style={{
                  borderColor: theme.colors.border,
                  backgroundColor: theme.colors.canvasBg,
                  color: theme.colors.textSecondary,
                }}
              >
                Add Sector
              </Link>
            </nav>
          </div>
        </div>
      </header>

      {/* Left Sidebar + Main Workspace */}
      <div className="flex flex-1 flex-col lg:flex-row">
        {/* LEFT SIDEBAR: Sample Cases & Recent Checks */}
        <aside
          className="w-full shrink-0 border-b p-4 lg:w-72 lg:border-r lg:border-b-0"
          style={{
            backgroundColor: theme.colors.sidebarBg,
            color: theme.colors.sidebarText,
            borderColor: sidebarBorder,
          }}
        >
          <div className="space-y-5">
            {/* Start New Check */}
            <button
              type="button"
              disabled={creatingSession || Boolean(runningScenarioId)}
              onClick={handleCreateBlankSession}
              className="btn-tactile flex min-h-[42px] w-full cursor-pointer items-center justify-center gap-2 rounded-md bg-[var(--btn-bg)] px-3 py-2 text-xs font-bold hover:bg-[var(--btn-hover)] disabled:opacity-50"
              style={primaryBtnStyle}
            >
              {creatingSession ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Plus className="h-4 w-4" />
              )}
              <span>{creatingSession ? "Starting..." : "Start New Check"}</span>
            </button>

            {/* Try a Sample Case */}
            <div className="space-y-2">
              <h2
                className="text-xs font-bold uppercase tracking-wider"
                style={{ color: theme.colors.sidebarMuted }}
              >
                Try a Sample Case
              </h2>

              <div className="space-y-2">
                {theme.scenarios.map((scenario) => {
                  const isRunning = runningScenarioId === scenario.id;
                  return (
                    <button
                      key={scenario.id}
                      type="button"
                      disabled={Boolean(runningScenarioId) || creatingSession}
                      onClick={() => handleRunScenario(scenario)}
                      className="btn-tactile block min-h-[44px] w-full cursor-pointer rounded-md border p-3 text-left transition-colors disabled:opacity-60"
                      style={{
                        borderColor: isRunning ? theme.colors.accentBg : sidebarBorder,
                        backgroundColor: isRunning ? sidebarActiveBg : sidebarCardBg,
                        color: theme.colors.sidebarText,
                      }}
                    >
                      <div className="mb-1.5 flex items-center justify-between gap-2">
                        <span
                          className="rounded px-2 py-0.5 text-[10px] font-bold"
                          style={{
                            backgroundColor: theme.colors.accentBg,
                            color: theme.colors.accentText,
                          }}
                        >
                          {scenario.badge}
                        </span>
                        {isRunning ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Play
                            className="h-3.5 w-3.5 shrink-0"
                            style={{ color: theme.colors.sidebarMuted }}
                          />
                        )}
                      </div>
                      <p className="text-xs font-semibold leading-snug">{scenario.label}</p>
                      <p
                        className="mt-1 line-clamp-2 text-[11px] leading-snug"
                        style={{ color: theme.colors.sidebarMuted }}
                      >
                        {scenario.summary}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Banking-only simple privacy notice */}
            {pack.pack_id === "banking-sbp" && (
              <div
                className="flex items-start gap-2 rounded-md border p-3 text-xs"
                style={{
                  borderColor: sidebarBorder,
                  backgroundColor: sidebarCardBg,
                }}
              >
                <Shield
                  className="mt-0.5 h-4 w-4 shrink-0"
                  style={{ color: theme.colors.accentBg }}
                />
                <div className="space-y-0.5">
                  <p className="font-semibold leading-snug">
                    Private OTP &amp; CNIC numbers are automatically hidden.
                  </p>
                  {activeSessionPiiCount > 0 && (
                    <p className="text-[11px]" style={{ color: theme.colors.sidebarMuted }}>
                      Hidden in this check: {activeSessionPiiCount}
                    </p>
                  )}
                </div>
              </div>
            )}

            {/* Recent Checks */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <h2
                  className="text-xs font-bold uppercase tracking-wider"
                  style={{ color: theme.colors.sidebarMuted }}
                >
                  Recent Checks
                </h2>
                <span className="text-xs font-medium" style={{ color: theme.colors.sidebarMuted }}>
                  {portalSessions.length}
                </span>
              </div>

              {portalSessions.length === 0 ? (
                <p
                  className="rounded-md border border-dashed p-3 text-center text-xs"
                  style={{
                    borderColor: sidebarBorder,
                    color: theme.colors.sidebarMuted,
                  }}
                >
                  No checks yet. Pick a sample case above to begin.
                </p>
              ) : (
                <div className="max-h-72 space-y-1.5 overflow-y-auto pr-0.5">
                  {portalSessions.map((sess) => {
                    const selected = sess.session_id === activeSessionId;
                    const pill = getStatusPillStyle(sess.status, sidebarIsDark);
                    return (
                      <button
                        key={sess.session_id}
                        type="button"
                        onClick={() => handleSelectExistingSession(sess)}
                        className="block min-h-[44px] w-full cursor-pointer rounded-md border px-3 py-2 text-left transition-colors"
                        style={{
                          borderColor: selected ? theme.colors.accentBg : sidebarBorder,
                          backgroundColor: selected ? sidebarActiveBg : sidebarCardBg,
                          color: theme.colors.sidebarText,
                        }}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <p className="truncate text-xs font-semibold">{sess.title}</p>
                          <span
                            className="inline-flex shrink-0 items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-bold"
                            style={{
                              backgroundColor: pill.bg,
                              color: pill.text,
                            }}
                          >
                            <pill.Icon className="h-3 w-3" />
                            <span>{pill.label}</span>
                          </span>
                        </div>
                        <p
                          className="mt-1 text-[11px]"
                          style={{ color: theme.colors.sidebarMuted }}
                        >
                          {sess.turns.length}{" "}
                          {sess.turns.length === 1 ? "message" : "messages"}
                          {sess.alerts.length > 0
                            ? `, ${sess.alerts.length} ${sess.alerts.length === 1 ? "alert" : "alerts"}`
                            : ", No issues"}
                        </p>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </aside>

        {/* MAIN WORKSPACE */}
        <main className="min-w-0 flex-1 p-4 lg:p-5">
          {scenarioProgress && (
            <div
              role="status"
              className="mb-4 flex items-center gap-2.5 rounded-lg border px-4 py-3 text-xs font-semibold"
              style={{
                borderColor: theme.colors.accentBg,
                backgroundColor: theme.colors.accentTint,
                color: theme.colors.accentTintText,
              }}
            >
              <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
              <span>{scenarioProgress}</span>
            </div>
          )}

          {portalError && (
            <div
              role="alert"
              className="mb-4 rounded-lg border px-4 py-3 text-xs font-medium"
              style={{
                borderColor: theme.isDarkSurface ? "#7F1D1D" : "#FCA5A5",
                backgroundColor: theme.isDarkSurface ? "#261416" : "#FEF2F2",
                color: theme.isDarkSurface ? "#FCA5A5" : "#991B1B",
              }}
            >
              {portalError}
            </div>
          )}

          {!activeSessionId ? (
            /* Friendly 3-Step Empty State */
            <div
              className="mx-auto max-w-3xl rounded-lg border p-6"
              style={{
                backgroundColor: theme.colors.surfaceBg,
                borderColor: theme.colors.border,
              }}
            >
              <div
                className="flex flex-wrap items-start justify-between gap-3 border-b pb-4"
                style={{ borderColor: theme.colors.border }}
              >
                <div className="space-y-1">
                  <p
                    className="text-xs font-bold uppercase tracking-wider"
                    style={{ color: theme.colors.accentTintText }}
                  >
                    {theme.institutionLabel}
                  </p>
                  <h2
                    className="text-xl font-bold tracking-tight"
                    style={{ color: theme.colors.textPrimary }}
                  >
                    {theme.workspaceTitle}
                  </h2>
                  <p
                    className="text-sm leading-relaxed"
                    style={{ color: theme.colors.textSecondary }}
                  >
                    {theme.portalSubtitle}
                  </p>
                </div>
                <span
                  className="font-urdu text-sm font-bold leading-[1.9]"
                  dir="rtl"
                  lang="ur"
                  style={{ color: theme.colors.accentTintText }}
                >
                  {theme.urduTitle}
                </span>
              </div>

              {/* Simple 3-Step Guide */}
              <div className="my-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
                {[
                  {
                    step: "1",
                    title: "Pick a case or speak live",
                    desc: "Pick a sample case on the left or start a live check in Urdu or English.",
                  },
                  {
                    step: "2",
                    title: "Scan a photo of the slip or bill",
                    desc: "Upload a photo of a prescription, fee sheet, or bill to check it against what was said.",
                  },
                  {
                    step: "3",
                    title: "Share the spoken Urdu safety card",
                    desc: "Play clear Urdu voice guidance, show the QR code, or download the official PDF receipt.",
                  },
                ].map((item) => (
                  <div
                    key={item.step}
                    className="rounded-md border p-3.5"
                    style={{
                      borderColor: theme.colors.border,
                      backgroundColor: theme.colors.canvasBg,
                    }}
                  >
                    <span
                      className="inline-flex h-6 w-6 items-center justify-center rounded-md text-xs font-bold"
                      style={{
                        backgroundColor: theme.colors.accentBg,
                        color: theme.colors.accentText,
                      }}
                    >
                      {item.step}
                    </span>
                    <h3
                      className="mt-2 text-xs font-bold"
                      style={{ color: theme.colors.textPrimary }}
                    >
                      {item.title}
                    </h3>
                    <p
                      className="mt-1 text-xs leading-relaxed"
                      style={{ color: theme.colors.textSecondary }}
                    >
                      {item.desc}
                    </p>
                  </div>
                ))}
              </div>

              {/* Primary Launch Buttons */}
              <div className="flex flex-wrap items-center gap-3">
                {theme.scenarios.length > 0 && (
                  <button
                    type="button"
                    disabled={Boolean(runningScenarioId) || creatingSession}
                    onClick={() => handleRunScenario(theme.scenarios[0])}
                    className="btn-tactile inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-md bg-[var(--btn-bg)] px-5 py-2.5 text-sm font-bold hover:bg-[var(--btn-hover)] disabled:opacity-50"
                    style={primaryBtnStyle}
                  >
                    <Play className="h-4 w-4" />
                    <span>Run First Sample Case</span>
                  </button>
                )}

                <button
                  type="button"
                  disabled={creatingSession || Boolean(runningScenarioId)}
                  onClick={handleCreateBlankSession}
                  className="btn-tactile inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-md border px-4 py-2.5 text-sm font-bold disabled:opacity-50"
                  style={{
                    borderColor: theme.colors.border,
                    backgroundColor: theme.colors.canvasBg,
                    color: theme.colors.textPrimary,
                  }}
                >
                  <Mic className="h-4 w-4" style={{ color: theme.colors.accentBg }} />
                  <span>Start Live Voice Check</span>
                </button>

                {portalSessions.length > 0 && (
                  <button
                    type="button"
                    onClick={() => handleSelectExistingSession(portalSessions[0])}
                    className="btn-tactile inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 rounded-md border px-4 py-2.5 text-xs font-semibold"
                    style={{
                      borderColor: theme.colors.accentBg,
                      backgroundColor: theme.colors.accentTint,
                      color: theme.colors.accentTintText,
                    }}
                  >
                    <FileCheck2 className="h-4 w-4" />
                    <span>Open Latest Check</span>
                  </button>
                )}
              </div>
            </div>
          ) : (
            <SessionWorkspace
              key={activeSessionId}
              sessionId={activeSessionId}
              pack={pack}
              theme={theme}
              readyz={readyz}
              initialSession={activeInitialSession}
              initialEvents={activeInitialEvents}
              onSessionUpdated={handleActiveSessionUpdated}
            />
          )}
        </main>
      </div>
    </div>
  );
}
