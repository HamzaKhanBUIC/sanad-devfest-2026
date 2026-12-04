"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowUpRight,
  BookOpen,
  CheckCircle2,
  FileUp,
  HardHat,
  Landmark,
  Layers,
  Loader2,
  Play,
  PlusCircle,
  RadioTower,
  Scale,
  Search,
  ShieldAlert,
  Sprout,
  Stethoscope,
} from "lucide-react";
import { Navbar } from "@/components/navbar";
import { api } from "@/lib/api";
import type { BrandConfig, PackSummary, RagSearchResult, ReadyzStatus } from "@/lib/types";

const DEFAULT_PORTAL_CHIPS = [
  { id: "healthcare-pk", label: "Healthcare Clinic", domain: "Medical & Prescriptions" },
  { id: "banking-sbp", label: "Banking & Fraud", domain: "Consumer Finance" },
  { id: "field-ops", label: "Field & Solar Safety", domain: "Equipment & Grid" },
  { id: "legal-civic", label: "Legal & Civic", domain: "Bills & Citizen Rights" },
];

const SECTOR_TEMPLATES = [
  {
    key: "agri-mandi",
    buttonLabel: "Load Agriculture & Mandi Template",
    subtitle: "Dealer / Farmer, Max 3% commission",
    packId: "agri-mandi",
    name: "Agriculture & Mandi Protection Desk",
    industry: "Agriculture",
    role1: "Dealer",
    role2: "Farmer",
    vocabText: "urea, DAP, Kissan Card, pesticide, commission, mandi, wheat",
    ruleField: "commission_pct",
    ruleMax: "3",
    policyTitle: "Punjab & Sindh Mandi Protection Guidelines",
    policyContent:
      "# Agriculture & Mandi Protection Guidelines\n" +
      "- Maximum dealer commission on wheat, cotton, and rice auctions is strictly 3% (commission_pct <= 3).\n" +
      "- Kissan Card subsidized urea and DAP fertilizer bags must be billed at official notified rates with zero hidden tie-in pesticides.\n" +
      "- A written Urdu and numeric receipt showing gross weight, deductions, and net payable PKR is required before farmer thumbprint.",
    ragQuery: "Kissan Card urea commission limit mandi receipt",
  },
  {
    key: "telecom-pta",
    buttonLabel: "Load Telecom & SIM Safety Template",
    subtitle: "Franchise Agent / Subscriber, Zero hidden charges",
    packId: "telecom-pta",
    name: "Telecom & SIM Safety Desk",
    industry: "Telecom",
    role1: "Franchise Agent",
    role2: "Subscriber",
    vocabText: "PTA, biometric SIM, Jazz, Zong, Telenor, hidden VAS, balance deduction",
    ruleField: "hidden_charge_pkr",
    ruleMax: "0",
    policyTitle: "PTA Consumer Protection & SIM Safety Rules",
    policyContent:
      "# Telecom & SIM Safety Guidelines\n" +
      "- Unauthorized paid services and hidden balance deductions are strictly prohibited (hidden_charge_pkr <= 0).\n" +
      "- Biometric SIM verification at Jazz, Zong, Telenor, or Ufone franchises must issue an SMS confirmation and never register extra SIMs on a CNIC without clear consent.\n" +
      "- Subscribers may dial 668 or call PTA Helpline 0800-55055 to block unauthorized SIMs and claim balance refunds.",
    ragQuery: "PTA biometric SIM hidden balance deduction refund",
  },
] as const;

function SectorChipIcon({ packId }: { packId: string }) {
  if (packId.includes("health")) return <Stethoscope className="h-3.5 w-3.5 text-[#065F46]" />;
  if (packId.includes("bank")) return <Landmark className="h-3.5 w-3.5 text-[#1E3A8A]" />;
  if (packId.includes("field")) return <HardHat className="h-3.5 w-3.5 text-[#B45309]" />;
  if (packId.includes("legal")) return <Scale className="h-3.5 w-3.5 text-[#7F1D1D]" />;
  if (packId.includes("agri")) return <Sprout className="h-3.5 w-3.5 text-[#15803D]" />;
  if (packId.includes("telecom")) return <RadioTower className="h-3.5 w-3.5 text-[#1D4ED8]" />;
  return <Layers className="h-3.5 w-3.5 text-[#3F3F46]" />;
}

export default function AddSectorPage() {
  const router = useRouter();
  const [brand, setBrand] = useState<BrandConfig | null>(null);
  const [readyz, setReadyz] = useState<ReadyzStatus | null>(null);
  const [packs, setPacks] = useState<PackSummary[]>([]);
  const [daylight, setDaylight] = useState(false);

  const [packId, setPackId] = useState("cold-chain-logistics");
  const [name, setName] = useState("Cold-Chain Medicine Delivery");
  const [industry, setIndustry] = useState("Logistics");
  const [role1, setRole1] = useState("Dispatcher");
  const [role2, setRole2] = useState("Driver");
  const [vocabText, setVocabText] = useState("cold storage, vaccine box, temperature, manifest");
  const [ruleField, setRuleField] = useState("temp_c");
  const [ruleMax, setRuleMax] = useState("8");

  const [targetPack, setTargetPack] = useState("healthcare-pk");
  const [policyTitle, setPolicyTitle] = useState("Official Safety Guidelines");
  const [policyContent, setPolicyContent] = useState(
    "# Cold-Chain Delivery Guidelines\nAll vaccine shipments must stay between 2C and 8C at all times."
  );

  const [ragQuery, setRagQuery] = useState("Augmentin Calamox duplicate penicillin");
  const [ragResult, setRagResult] = useState<RagSearchResult | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const refreshPacks = async () => {
    const [b, r, p] = await Promise.all([api.getBrand(), api.getReadyz(), api.listPacks()]);
    setBrand(b);
    setReadyz(r);
    setPacks(p);
  };

  useEffect(() => {
    void refreshPacks();
  }, []);

  const applyTemplate = (tpl: (typeof SECTOR_TEMPLATES)[number]) => {
    setPackId(tpl.packId);
    setName(tpl.name);
    setIndustry(tpl.industry);
    setRole1(tpl.role1);
    setRole2(tpl.role2);
    setVocabText(tpl.vocabText);
    setRuleField(tpl.ruleField);
    setRuleMax(tpl.ruleMax);
    setPolicyTitle(tpl.policyTitle);
    setPolicyContent(tpl.policyContent);
    setRagQuery(tpl.ragQuery);
    setErrorMsg(null);
    setStatusMsg(
      `Loaded "${tpl.name}". Click "Create Portal" to set it up, then click "Save Guidelines".`
    );
  };

  const handleCreatePack = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setStatusMsg(null);
    setErrorMsg(null);
    try {
      const cleanId = packId.toLowerCase().replace(/[^a-z0-9-]/g, "-");
      const parsedMax = Number(ruleMax);
      const cleanShort =
        name.length <= 26
          ? name
          : name
              .slice(0, 26)
              .replace(/\s+\S*$/, "")
              .replace(/[\s&,-]+$/, "") || name.slice(0, 22);
      await api.createPack({
        pack_id: cleanId,
        name,
        short_name: cleanShort,
        industry,
        description: `Voice and document safety verification workspace for ${industry}.`,
        language_default: "ur",
        speaker_roles: { S1: role1, S2: role2 },
        additional_vocab: vocabText
          .split(",")
          .map((v) => v.trim())
          .filter(Boolean)
          .map((content) => ({ content, sounds_like: [] })),
        rules: {
          numeric_thresholds: [
            {
              field: ruleField,
              label: `${ruleField} Limit`,
              max_value: Number.isNaN(parsedMax) ? 8 : parsedMax,
              severity: "critical",
              hard_veto: true,
            },
          ],
          spoken_vs_doc_fields: [
            {
              field: ruleField,
              label: `${ruleField} Mismatch`,
              tolerance_pct: 5,
              severity: "critical",
              hard_veto: true,
            },
          ],
        },
      });
      await refreshPacks();
      setTargetPack(cleanId);
      setStatusMsg(
        `Portal "${name}" is ready. Save your official guidelines on the right or open your live portal now.`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not create portal");
    } finally {
      setBusy(false);
    }
  };

  const handleIngestText = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setStatusMsg(null);
    setErrorMsg(null);
    try {
      const res = await api.ingestPolicyText(targetPack, {
        doc_id: policyTitle.toLowerCase().replace(/[^a-z0-9]+/g, "_"),
        title: policyTitle,
        content: policyContent,
      });
      setStatusMsg(
        `Saved guidelines (${res.chunks_indexed} section${res.chunks_indexed === 1 ? "" : "s"} ready for lookup).`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not save guidelines");
    } finally {
      setBusy(false);
    }
  };

  const handleUploadPolicyFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    setStatusMsg(null);
    setErrorMsg(null);
    try {
      const res = await api.uploadPolicyFile(
        targetPack,
        file.name.replace(/\.[^.]+$/, "").toLowerCase(),
        file.name,
        file
      );
      setStatusMsg(
        `Uploaded "${file.name}" (${res.chunks_indexed} section${res.chunks_indexed === 1 ? "" : "s"} saved).`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not upload document");
    } finally {
      setBusy(false);
      e.target.value = "";
    }
  };

  const handleSearchRules = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await api.searchPackRag(targetPack, ragQuery, 4);
      setRagResult(res);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Rule lookup failed");
    } finally {
      setBusy(false);
    }
  };

  const handleLaunchCheck = async () => {
    setBusy(true);
    setErrorMsg(null);
    try {
      const sess = await api.createSession(targetPack, "ur", "Staff Member");
      router.push(`/session/${sess.session_id}`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not start live check");
      setBusy(false);
    }
  };

  const portalChips =
    packs.length > 0
      ? packs.map((p) => ({
          id: p.pack_id,
          label: p.short_name || p.name,
          domain: p.industry,
        }))
      : DEFAULT_PORTAL_CHIPS;

  const selectedPortalName =
    portalChips.find((c) => c.id === targetPack)?.label || targetPack;

  const topScorePct = ragResult
    ? Math.min(100, Math.max(0, Math.round(ragResult.top_score * 100)))
    : 0;

  const isDark = daylight;

  const inputClass =
    "min-h-[40px] w-full rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--text-primary)] focus:outline-none";

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <Navbar
        brand={brand}
        readyz={readyz}
        daylight={daylight}
        onToggleDaylight={() => setDaylight((d) => !d)}
      />

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6 sm:py-8">
        {/* Page Header */}
        <section className="surface-card flex flex-wrap items-center justify-between gap-4 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
          <div className="space-y-1">
            <h1 className="text-xl font-bold tracking-tight text-[var(--text-primary)] sm:text-2xl">
              Add a New Sector Portal
            </h1>
            <p className="max-w-2xl text-sm leading-relaxed text-[var(--text-secondary)]">
              Set up a custom safety desk for any industry in under a minute.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <Link
              href={`/portal/${targetPack}`}
              className="btn-tactile inline-flex min-h-[40px] items-center gap-1.5 rounded-md bg-[#0C5E44] px-4 py-2 text-xs font-semibold text-white whitespace-nowrap hover:bg-[#094A35]"
            >
              <span>Open Live Portal</span>
              <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleLaunchCheck()}
              className="btn-tactile inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] whitespace-nowrap hover:bg-[var(--bg-elevated)] disabled:opacity-50"
            >
              <Play className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Start Live Check</span>
            </button>
          </div>
        </section>

        {/* Active Portals Selector */}
        <section className="surface-card rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-[var(--text-primary)]">
              Active Portals ({portalChips.length})
            </span>
            <span className="text-[var(--text-secondary)]">
              Selected:{" "}
              <strong className="font-semibold text-[var(--text-primary)]">
                {selectedPortalName}
              </strong>
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            {portalChips.map((chip) => {
              const selected = targetPack === chip.id;
              return (
                <button
                  key={chip.id}
                  type="button"
                  onClick={() => setTargetPack(chip.id)}
                  className={`btn-tactile flex min-h-[40px] cursor-pointer items-center gap-2 rounded-md border px-3 py-1.5 text-left text-xs transition-colors ${
                    selected
                      ? "border-[var(--text-primary)] bg-[var(--text-primary)] text-[var(--bg-surface)]"
                      : "border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-primary)] hover:border-[var(--border-strong)]"
                  }`}
                >
                  {!selected && <SectorChipIcon packId={chip.id} />}
                  <div>
                    <div className="font-semibold">{chip.label}</div>
                    <div
                      className={`text-[11px] ${
                        selected ? "opacity-80" : "text-[var(--text-muted)]"
                      }`}
                    >
                      {chip.domain}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {statusMsg && (
          <div
            className={`flex flex-wrap items-center justify-between gap-3 rounded-lg border px-4 py-3 text-xs ${
              isDark
                ? "border-[#065F46] bg-[#064E3B]/50 text-[#6EE7B7]"
                : "border-[#A7F3D0] bg-[#ECFDF5] text-[#065F46]"
            }`}
          >
            <div className="flex items-center gap-2 font-medium">
              <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{statusMsg}</span>
            </div>
            <Link
              href={`/portal/${targetPack}`}
              className="btn-tactile inline-flex min-h-[40px] shrink-0 items-center gap-1 rounded-md bg-[#065F46] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#047857]"
            >
              <span>Open Live Portal</span>
              <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
        )}

        {errorMsg && (
          <div
            role="alert"
            className={`flex items-center gap-2 rounded-lg border px-4 py-3 text-xs font-medium ${
              isDark
                ? "border-[#7F1D1D] bg-[#450A0A] text-[#FCA5A5]"
                : "border-[#FECACA] bg-[#FEF2F2] text-[#991B1B]"
            }`}
          >
            <ShieldAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Quick Templates */}
        <section className="surface-card rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold text-[var(--text-primary)]">Quick Templates</span>
            <span className="text-xs text-[var(--text-secondary)]">
              Prefill the form and official guidelines in one click
            </span>
          </div>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {SECTOR_TEMPLATES.map((tpl) => (
              <button
                key={tpl.key}
                type="button"
                onClick={() => applyTemplate(tpl)}
                className={`btn-tactile flex min-h-[56px] cursor-pointer items-center justify-between gap-3 rounded-md border px-3.5 py-2.5 text-left text-xs transition-colors ${
                  packId === tpl.packId
                    ? "border-[var(--text-primary)] bg-[var(--bg-elevated)]"
                    : "border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-elevated)]"
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)]">
                    <SectorChipIcon packId={tpl.packId} />
                  </div>
                  <div>
                    <div className="font-semibold text-[var(--text-primary)]">
                      {tpl.buttonLabel}
                    </div>
                    <div className="text-[11px] text-[var(--text-muted)]">{tpl.subtitle}</div>
                  </div>
                </div>
                <span className="shrink-0 rounded-sm border border-[var(--border-strong)] px-2 py-0.5 text-[11px] font-semibold text-[var(--text-secondary)]">
                  Use
                </span>
              </button>
            ))}
          </div>
        </section>

        {/* 2-Column Builder & Guidelines */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {/* Left Panel: Create Portal */}
          <section className="surface-card rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
            <form onSubmit={handleCreatePack} className="space-y-4">
              <div className="border-b border-[var(--border-subtle)] pb-3">
                <h2 className="text-sm font-bold text-[var(--text-primary)]">
                  1. Create a Sector Portal
                </h2>
                <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                  Define the roles, key terms, and maximum safe limit to check automatically.
                </p>
              </div>

              <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <label
                    htmlFor="portal-id"
                    className="block text-xs font-semibold text-[var(--text-primary)]"
                  >
                    Portal ID
                  </label>
                  <input
                    id="portal-id"
                    value={packId}
                    onChange={(e) => setPackId(e.target.value)}
                    placeholder="e.g. agri-mandi"
                    className={inputClass}
                    required
                  />
                </div>
                <div className="space-y-1">
                  <label
                    htmlFor="portal-industry"
                    className="block text-xs font-semibold text-[var(--text-primary)]"
                  >
                    Industry
                  </label>
                  <input
                    id="portal-industry"
                    value={industry}
                    onChange={(e) => setIndustry(e.target.value)}
                    placeholder="e.g. Agriculture"
                    className={inputClass}
                    required
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="portal-name"
                  className="block text-xs font-semibold text-[var(--text-primary)]"
                >
                  Portal Name
                </label>
                <input
                  id="portal-name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Agriculture & Mandi Protection Desk"
                  className={inputClass}
                  required
                />
              </div>

              <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <label
                    htmlFor="staff-role"
                    className="block text-xs font-semibold text-[var(--text-primary)]"
                  >
                    Staff Role
                  </label>
                  <input
                    id="staff-role"
                    value={role1}
                    onChange={(e) => setRole1(e.target.value)}
                    placeholder="e.g. Dealer"
                    className={inputClass}
                  />
                </div>
                <div className="space-y-1">
                  <label
                    htmlFor="citizen-role"
                    className="block text-xs font-semibold text-[var(--text-primary)]"
                  >
                    Citizen / Customer Role
                  </label>
                  <input
                    id="citizen-role"
                    value={role2}
                    onChange={(e) => setRole2(e.target.value)}
                    placeholder="e.g. Farmer"
                    className={inputClass}
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="important-words"
                  className="block text-xs font-semibold text-[var(--text-primary)]"
                >
                  Important Words to Recognize
                </label>
                <input
                  id="important-words"
                  value={vocabText}
                  onChange={(e) => setVocabText(e.target.value)}
                  placeholder="Comma-separated words, e.g. urea, DAP, Kissan Card, commission"
                  className={inputClass}
                />
              </div>

              <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <label
                    htmlFor="field-to-check"
                    className="block text-xs font-semibold text-[var(--text-primary)]"
                  >
                    Field to Check
                  </label>
                  <input
                    id="field-to-check"
                    value={ruleField}
                    onChange={(e) => setRuleField(e.target.value)}
                    placeholder="e.g. commission_pct"
                    className={inputClass}
                  />
                </div>
                <div className="space-y-1">
                  <label
                    htmlFor="max-limit"
                    className="block text-xs font-semibold text-[var(--text-primary)]"
                  >
                    Maximum Allowed Limit
                  </label>
                  <input
                    id="max-limit"
                    value={ruleMax}
                    onChange={(e) => setRuleMax(e.target.value)}
                    placeholder="e.g. 3"
                    className={inputClass}
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={busy}
                className="btn-tactile flex min-h-[40px] w-full cursor-pointer items-center justify-center gap-2 rounded-md bg-[var(--text-primary)] py-2.5 text-xs font-semibold text-[var(--bg-surface)] hover:opacity-90 disabled:opacity-50"
              >
                {busy ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <PlusCircle className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>Create Portal</span>
              </button>
            </form>
          </section>

          {/* Right Panel: Add Official Rules & Guidelines + Test Rule Lookup */}
          <section className="surface-card rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-3">
                <div>
                  <h2 className="text-sm font-bold text-[var(--text-primary)]">
                    2. Add Official Rules &amp; Guidelines
                  </h2>
                  <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                    Upload a document or paste guidelines so Sanad checks every case against them.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <label
                    htmlFor="select-portal"
                    className="text-xs font-semibold text-[var(--text-secondary)]"
                  >
                    Select Portal
                  </label>
                  <select
                    id="select-portal"
                    value={targetPack}
                    onChange={(e) => setTargetPack(e.target.value)}
                    className="min-h-[40px] rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-medium text-[var(--text-primary)] focus:border-[var(--text-primary)] focus:outline-none"
                  >
                    {packs.map((p) => (
                      <option key={p.pack_id} value={p.pack_id}>
                        {p.short_name || p.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <form onSubmit={handleIngestText} className="space-y-3 text-xs">
                <div className="space-y-1">
                  <label
                    htmlFor="guideline-title"
                    className="block text-xs font-semibold text-[var(--text-primary)]"
                  >
                    Guideline Title
                  </label>
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      id="guideline-title"
                      value={policyTitle}
                      onChange={(e) => setPolicyTitle(e.target.value)}
                      placeholder="e.g. Official Safety Guidelines"
                      className={`min-w-[180px] flex-1 ${inputClass}`}
                    />
                    <label className="btn-tactile inline-flex min-h-[40px] shrink-0 cursor-pointer items-center gap-1.5 rounded-md border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3 py-2 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--text-primary)]">
                      <FileUp className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Upload PDF / Document</span>
                      <input
                        type="file"
                        accept=".pdf,.md,.txt"
                        onChange={handleUploadPolicyFile}
                        className="hidden"
                      />
                    </label>
                  </div>
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="paste-guidelines"
                    className="block text-xs font-semibold text-[var(--text-primary)]"
                  >
                    Paste Guidelines
                  </label>
                  <textarea
                    id="paste-guidelines"
                    rows={4}
                    value={policyContent}
                    onChange={(e) => setPolicyContent(e.target.value)}
                    className={`${inputClass} p-2.5 leading-relaxed`}
                  />
                </div>

                <button
                  type="submit"
                  disabled={busy}
                  className="btn-tactile min-h-[40px] cursor-pointer rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] px-4 py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] disabled:opacity-50"
                >
                  Save Guidelines
                </button>
              </form>

              <form
                onSubmit={handleSearchRules}
                className="space-y-3 border-t border-[var(--border-subtle)] pt-4"
              >
                <div className="flex items-center gap-1.5">
                  <BookOpen className="h-3.5 w-3.5 text-[var(--text-primary)]" aria-hidden="true" />
                  <label
                    htmlFor="rule-lookup-input"
                    className="text-xs font-bold text-[var(--text-primary)]"
                  >
                    Test Rule Lookup ({selectedPortalName})
                  </label>
                </div>
                <div className="flex gap-2">
                  <input
                    id="rule-lookup-input"
                    value={ragQuery}
                    onChange={(e) => setRagQuery(e.target.value)}
                    placeholder="Ask a question to check matching guidelines..."
                    className={`min-w-0 flex-1 ${inputClass}`}
                  />
                  <button
                    type="submit"
                    disabled={busy}
                    className="btn-tactile inline-flex min-h-[40px] shrink-0 cursor-pointer items-center gap-1.5 rounded-md bg-[var(--text-primary)] px-3.5 py-2 text-xs font-semibold text-[var(--bg-surface)] hover:opacity-90 disabled:opacity-50"
                  >
                    <Search className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Test</span>
                  </button>
                </div>

                {ragResult && (
                  <div className="space-y-3 pt-1 text-xs">
                    <div className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3">
                      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-[var(--text-primary)]">
                          Guideline Relevance
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 rounded-sm border px-2 py-0.5 text-[11px] font-semibold ${
                            ragResult.requires_human_review
                              ? isDark
                                ? "border-[#78350F] bg-[#451A03] text-[#FCD34D]"
                                : "border-[#FDE68A] bg-[#FFFBEB] text-[#92400E]"
                              : isDark
                                ? "border-[#065F46] bg-[#064E3B] text-[#6EE7B7]"
                                : "border-[#A7F3D0] bg-[#ECFDF5] text-[#065F46]"
                          }`}
                        >
                          {ragResult.requires_human_review ? (
                            <ShieldAlert className="h-3 w-3" aria-hidden="true" />
                          ) : (
                            <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                          )}
                          <span>
                            {ragResult.requires_human_review
                              ? "Needs Staff Review"
                              : "Strong Match"}
                          </span>
                        </span>
                      </div>

                      <div className="h-2 w-full overflow-hidden rounded-xs bg-[var(--bg-surface)]">
                        <div
                          className={`h-full transition-all duration-300 ${
                            ragResult.requires_human_review ? "bg-[#D97706]" : "bg-[#059669]"
                          }`}
                          style={{ width: `${Math.max(8, topScorePct)}%` }}
                        />
                      </div>
                    </div>

                    {ragResult.citations.map((c) => (
                      <div
                        key={c.chunk_id}
                        className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3"
                      >
                        <div className="font-semibold text-[var(--text-primary)]">
                          {c.section}
                        </div>
                        <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
                          {c.excerpt}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </form>
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
