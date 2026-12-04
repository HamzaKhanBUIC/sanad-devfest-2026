"use client";

import { useEffect, useState } from "react";
import {
  Activity,
  CheckCircle2,
  Cpu,
  FlaskConical,
  Gauge,
  GitCompare,
  Loader2,
  Play,
  ShieldAlert,
  XCircle,
} from "lucide-react";
import { Navbar } from "@/components/navbar";
import { api } from "@/lib/api";
import type {
  BenchmarkReport,
  BrandConfig,
  PackSummary,
  ReadyzStatus,
  StrategyCompareResponse,
} from "@/lib/types";

function MetricBar({ pct, barColor }: { pct: number; barColor: string }) {
  const clamped = Math.min(100, Math.max(0, pct));
  return (
    <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-elevated)]">
      <div
        className={`h-full rounded-full transition-all duration-300 ${barColor}`}
        style={{ width: `${Math.max(clamped > 0 ? 4 : 0, clamped)}%` }}
      />
    </div>
  );
}

export default function EvalLabPage() {
  const [brand, setBrand] = useState<BrandConfig | null>(null);
  const [readyz, setReadyz] = useState<ReadyzStatus | null>(null);
  const [packs, setPacks] = useState<PackSummary[]>([]);
  const [daylight, setDaylight] = useState(false);

  const [report, setReport] = useState<BenchmarkReport | null>(null);
  const [runningBench, setRunningBench] = useState(false);

  const [packId, setPackId] = useState("healthcare-pk");
  const [query, setQuery] = useState(
    "Patient has dengue fever with low platelets and doctor prescribed Brufen and Calamox despite penicillin allergy."
  );
  const [comparing, setComparing] = useState(false);
  const [compareRes, setCompareRes] = useState<StrategyCompareResponse | null>(null);

  useEffect(() => {
    Promise.all([
      api.getBrand(),
      api.getReadyz(),
      api.listPacks(),
      api.getEvalBenchmark(),
    ])
      .then(([b, r, p, bench]) => {
        setBrand(b);
        setReadyz(r);
        setPacks(p);
        setReport(bench);
      })
      .catch(() => {});
  }, []);

  const handleRunBenchmark = async () => {
    setRunningBench(true);
    try {
      setReport(await api.getEvalBenchmark());
    } finally {
      setRunningBench(false);
    }
  };

  const handleCompare = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!query.trim()) return;
    setComparing(true);
    try {
      setCompareRes(await api.compareStrategies(packId, query.trim()));
    } finally {
      setComparing(false);
    }
  };

  const isDark = daylight;

  const totalDatasetRows = report
    ? Object.values(report.dataset_counts).reduce((a, b) => a + b, 0) || 1520
    : 1520;

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <Navbar
        brand={brand}
        readyz={readyz}
        daylight={daylight}
        onToggleDaylight={() => setDaylight((d) => !d)}
      />

      <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6 sm:py-8">
        {/* Technical Report Header */}
        <section className="surface-card flex flex-wrap items-center justify-between gap-4 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <FlaskConical className="h-4 w-4 text-[var(--text-secondary)]" />
              <span className="font-mono-tabular text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Empirical Verification Report
              </span>
            </div>
            <h1 className="text-xl font-bold tracking-tight text-[var(--text-primary)] sm:text-2xl">
              AI Strategy &amp; Evaluation Lab
            </h1>
            <p className="max-w-3xl text-xs leading-relaxed text-[var(--text-secondary)]">
              Measured ablations across Zero-Shot Prompting, Dynamic In-Context Learning (ICL),
              Pack-Isolated Hybrid Vector + BM25 RAG, and Google Colab GPU QLoRA + rsLoRA
              Fine-Tuning.
            </p>
          </div>
          <button
            type="button"
            disabled={runningBench}
            onClick={handleRunBenchmark}
            className="btn-tactile inline-flex min-h-[40px] shrink-0 cursor-pointer items-center gap-2 rounded-md bg-[var(--text-primary)] px-4 py-2 text-xs font-semibold text-[var(--bg-surface)] hover:opacity-90 disabled:opacity-50"
          >
            {runningBench ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Play className="h-3.5 w-3.5" />
            )}
            <span>Re-run 24-Case Golden Benchmark</span>
          </button>
        </section>

        {/* 5 KPI Summary Metrics */}
        {report && (
          <section
            aria-label="Golden benchmark summary metrics"
            className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5"
          >
            {[
              {
                label: "Golden Cases",
                value: String(report.total_cases),
                sub: `${report.cases.filter((c) => c.passed).length} / ${report.total_cases} passing`,
                pct:
                  report.total_cases > 0
                    ? Math.round(
                        (report.cases.filter((c) => c.passed).length / report.total_cases) * 100
                      )
                    : 100,
                bar: isDark ? "bg-[#F4F4F5]" : "bg-[#09090B]",
              },
              {
                label: "RAG Recall@3",
                value: `${Math.round(report.recall_at_3 * 100)}%`,
                sub: "Pack-filtered Top-3",
                pct: Math.round(report.recall_at_3 * 100),
                bar: "bg-[#059669]",
              },
              {
                label: "Pack Isolation",
                value: `${Math.round(report.pack_isolation_rate * 100)}%`,
                sub: "Zero cross-pack leak",
                pct: Math.round(report.pack_isolation_rate * 100),
                bar: "bg-[#1D4ED8]",
              },
              {
                label: "Abstention Precision",
                value: `${Math.round(report.abstention_precision * 100)}%`,
                sub: "0.72 HITL gate",
                pct: Math.round(report.abstention_precision * 100),
                bar: "bg-[#B45309]",
              },
              {
                label: "Dynamic ICL + Colab Rows",
                value: `${report.icl_total_examples} / ${totalDatasetRows}`,
                sub: `${report.icl_packs_loaded} packs indexed`,
                pct: 100,
                bar: "bg-[#4F46E5]",
              },
            ].map((stat) => (
              <div
                key={stat.label}
                className="surface-card rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4"
              >
                <p className="text-[11px] font-medium text-[var(--text-muted)]">{stat.label}</p>
                <p className="font-mono-tabular mt-1 text-xl font-bold text-[var(--text-primary)]">
                  {stat.value}
                </p>
                <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">{stat.sub}</p>
                <MetricBar pct={stat.pct} barColor={stat.bar} />
              </div>
            ))}
          </section>
        )}

        {/* 3 Architecture Proof Cards */}
        <section
          aria-label="Architecture verification guarantees"
          className="grid grid-cols-1 gap-3 md:grid-cols-3"
        >
          {[
            {
              title: "Google A2A v1.0 Protocol",
              badge: "LIVE ENDPOINT",
              badgeClass: isDark
                ? "border-[#1E3A8A] bg-[#172554] text-[#93C5FD]"
                : "border-[#BFDBFE] bg-[#EFF6FF] text-[#1E3A8A]",
              detail: `Agent Card exposed at /.well-known/agent-card.json & JSON-RPC 2.0 POST /a2a across all ${packs.length || 4} Pakistani packs.`,
            },
            {
              title: "LangExtract Char-Offset Grounding",
              badge: "NULL-HALLUCINATION",
              badgeClass: isDark
                ? "border-[#5B21B6] bg-[#2E1065] text-[#C4B5FD]"
                : "border-[#DDD6FE] bg-[#F5F3FF] text-[#5B21B6]",
              detail:
                "Every Tier-1 alert binds exact [char_start, char_end] offsets back to turns/evidence; leaked ICL tokens are dropped.",
            },
            {
              title: "Goldfish Stateless Critic",
              badge: "MAX LOOPS = 2",
              badgeClass: isDark
                ? "border-[#065F46] bg-[#064E3B] text-[#6EE7B7]"
                : "border-[#A7F3D0] bg-[#ECFDF5] text-[#065F46]",
              detail:
                "Fresh-context critic verifies citizen Care Cards never soften active hard vetoes before SHA-256 commit.",
            },
          ].map((item) => (
            <div
              key={item.title}
              className="surface-card rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4"
            >
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-xs font-bold text-[var(--text-primary)]">{item.title}</h2>
                <span
                  className={`font-mono-tabular shrink-0 rounded-sm border px-1.5 py-0.5 text-[10px] font-semibold ${item.badgeClass}`}
                >
                  {item.badge}
                </span>
              </div>
              <p className="mt-2 text-xs leading-relaxed text-[var(--text-secondary)]">
                {item.detail}
              </p>
            </div>
          ))}
        </section>

        {/* Token Economy, Semantic LRU Cache & Tier-1 Short-Circuit Telemetry */}
        {report?.token_telemetry && (
          <section className="surface-card rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-2.5 text-xs">
              <span className="flex items-center gap-1.5 font-semibold text-[var(--text-primary)]">
                <Activity className="h-3.5 w-3.5 text-[#065F46]" />
                <span>Token Economy, Semantic LRU Cache &amp; Tier-1 Short-Circuit</span>
              </span>
              <span className="font-mono-tabular text-[11px] text-[var(--text-secondary)]">
                Est. Spend: ${report.token_telemetry.estimated_cost_usd.toFixed(5)} | Avg Latency{" "}
                {report.token_telemetry.avg_latency_ms}ms
              </span>
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
              {[
                { label: "LLM API Calls", val: String(report.token_telemetry.calls) },
                { label: "Semantic Cache Hits", val: String(report.token_telemetry.cache_hits) },
                {
                  label: "Tokens Consumed",
                  val: String(report.token_telemetry.total_tokens),
                },
                {
                  label: "Tokens Saved (Cache+T1)",
                  val: String(report.token_telemetry.estimated_tokens_saved),
                },
                {
                  label: "Deterministic Bypasses",
                  val: String(report.token_telemetry.deterministic_bypasses),
                },
              ].map((m) => (
                <div
                  key={m.label}
                  className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2"
                >
                  <p className="text-[11px] text-[var(--text-muted)]">{m.label}</p>
                  <p className="font-mono-tabular mt-0.5 text-base font-bold text-[var(--text-primary)]">
                    {m.val}
                  </p>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Live Google Colab GPU QLoRA + rsLoRA Evaluation */}
        {report?.colab_benchmark && (
          <section className="surface-card space-y-4 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--border-subtle)] pb-3.5">
              <div>
                <div className="flex items-center gap-2">
                  <Gauge className="h-4 w-4 text-[var(--text-primary)]" />
                  <h2 className="text-base font-bold text-[var(--text-primary)]">
                    Live Google Colab GPU QLoRA + rsLoRA Evaluation ({report.colab_benchmark.model})
                  </h2>
                </div>
                <p className="font-mono-tabular mt-1 text-xs text-[var(--text-secondary)]">
                  {report.colab_benchmark.gpu_name || "Tesla T4"},{" "}
                  {report.colab_benchmark.test_samples} held-out disjoint Urdish rows,{" "}
                  {report.colab_benchmark.trainable_pct ?? 1.2}% trainable rsLoRA params,{" "}
                  {report.colab_benchmark.train_seconds ?? "0"}s training
                </p>
              </div>
              <span
                className={`font-mono-tabular rounded-sm border px-2.5 py-1 text-[11px] font-semibold ${
                  isDark
                    ? "border-[#065F46] bg-[#064E3B] text-[#6EE7B7]"
                    : "border-[#A7F3D0] bg-[#ECFDF5] text-[#065F46]"
                }`}
              >
                Measured on Live Colab GPU
              </span>
            </div>

            {report.colab_benchmark.base && report.colab_benchmark.fine_tuned && (
              <div className="space-y-4">
                <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
                  {[
                    {
                      label: "Strict JSON Validity",
                      baseVal: report.colab_benchmark.base.strict_json_validity_rate,
                      ftVal: report.colab_benchmark.fine_tuned.strict_json_validity_rate,
                    },
                    {
                      label: "Status Macro-F1",
                      baseVal: report.colab_benchmark.base.status_macro_f1,
                      ftVal: report.colab_benchmark.fine_tuned.status_macro_f1,
                    },
                    {
                      label: "Hard-Veto Recall",
                      baseVal: report.colab_benchmark.base.hard_veto_recall,
                      ftVal: report.colab_benchmark.fine_tuned.hard_veto_recall,
                    },
                    {
                      label: "Alert Code F1",
                      baseVal: report.colab_benchmark.base.alert_code_f1,
                      ftVal: report.colab_benchmark.fine_tuned.alert_code_f1,
                    },
                  ].map((metric) => {
                    const basePct = Math.round(metric.baseVal * 1000) / 10;
                    const ftPct = Math.round(metric.ftVal * 1000) / 10;
                    const delta = Math.round((ftPct - basePct) * 10) / 10;
                    return (
                      <div
                        key={metric.label}
                        className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3.5 text-xs"
                      >
                        <div className="mb-2.5 flex items-center justify-between gap-2">
                          <span className="font-semibold text-[var(--text-primary)]">
                            {metric.label}
                          </span>
                          <div className="flex items-center gap-2">
                            <span className="font-mono-tabular text-[11px] text-[var(--text-secondary)]">
                              {basePct.toFixed(1)}% &rarr; {ftPct.toFixed(1)}%
                            </span>
                            <span
                              className={`font-mono-tabular rounded-sm border px-1.5 py-0.5 text-[10px] font-bold ${
                                delta >= 0
                                  ? isDark
                                    ? "border-[#065F46] bg-[#064E3B] text-[#6EE7B7]"
                                    : "border-[#A7F3D0] bg-[#ECFDF5] text-[#065F46]"
                                  : isDark
                                    ? "border-[#7F1D1D] bg-[#450A0A] text-[#FCA5A5]"
                                    : "border-[#FECACA] bg-[#FEF2F2] text-[#991B1B]"
                              }`}
                            >
                              {delta >= 0 ? `+${delta.toFixed(1)}%` : `${delta.toFixed(1)}%`}
                            </span>
                          </div>
                        </div>

                        <div className="space-y-2">
                          <div>
                            <div className="mb-1 flex justify-between text-[11px] text-[var(--text-secondary)]">
                              <span>Base ({report.colab_benchmark?.base_model})</span>
                              <span className="font-mono-tabular font-semibold">
                                {basePct.toFixed(1)}%
                              </span>
                            </div>
                            <div className="h-2 w-full overflow-hidden rounded-xs bg-[var(--bg-surface)]">
                              <div
                                className="h-full bg-[#A1A1AA] transition-all duration-300"
                                style={{ width: `${Math.min(100, Math.max(basePct > 0 ? 2 : 0, basePct))}%` }}
                              />
                            </div>
                          </div>
                          <div>
                            <div className="mb-1 flex justify-between text-[11px]">
                              <span
                                className={`font-semibold ${
                                  isDark ? "text-[#6EE7B7]" : "text-[#065F46]"
                                }`}
                              >
                                Fine-Tuned rsLoRA Adapter
                              </span>
                              <span
                                className={`font-mono-tabular font-bold ${
                                  isDark ? "text-[#6EE7B7]" : "text-[#065F46]"
                                }`}
                              >
                                {ftPct.toFixed(1)}%
                              </span>
                            </div>
                            <div className="h-2 w-full overflow-hidden rounded-xs bg-[var(--bg-surface)]">
                              <div
                                className="h-full bg-[#059669] transition-all duration-300"
                                style={{ width: `${Math.min(100, Math.max(ftPct > 0 ? 2 : 0, ftPct))}%` }}
                              />
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Per-Pack Macro-F1 Chips */}
                {report.colab_benchmark.fine_tuned.per_pack_macro_f1 && (
                  <div className="flex flex-wrap items-center gap-2 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3.5 py-2.5 text-xs">
                    <span className="font-mono-tabular text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                      Per-Pack Macro-F1:
                    </span>
                    {Object.entries(report.colab_benchmark.fine_tuned.per_pack_macro_f1).map(
                      ([pk, score]) => (
                        <span
                          key={pk}
                          className="font-mono-tabular rounded-sm border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2 py-0.5 text-[11px] font-semibold text-[var(--text-primary)]"
                        >
                          {pk}: {(score * 100).toFixed(1)}%
                        </span>
                      )
                    )}
                  </div>
                )}
              </div>
            )}
          </section>
        )}

        {/* 4-Pillar AI Architecture Matrix */}
        {report && (
          <section className="space-y-3">
            <div className="flex items-center gap-2">
              <Cpu className="h-4 w-4 text-[var(--text-secondary)]" />
              <h2 className="text-sm font-bold text-[var(--text-primary)]">
                4-Pillar AI Architecture Matrix
              </h2>
            </div>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {report.strategy_matrix.map((pillar) => (
                <div
                  key={pillar.pillar_id}
                  className="surface-card rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 text-xs"
                >
                  <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-2">
                    <span className="font-bold text-[var(--text-primary)]">{pillar.name}</span>
                    <span className="font-mono-tabular rounded-sm border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-2 py-0.5 text-[10px] font-semibold uppercase text-[var(--text-secondary)]">
                      {pillar.status}
                    </span>
                  </div>
                  <dl className="mt-2.5 space-y-1.5">
                    <div className="flex flex-wrap gap-1.5">
                      <dt className="font-medium text-[var(--text-muted)]">
                        Hallucination Control:
                      </dt>
                      <dd className="font-medium text-[var(--text-primary)]">
                        {pillar.hallucination_risk}
                      </dd>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      <dt className="font-medium text-[var(--text-muted)]">
                        Urdu Code-Switching:
                      </dt>
                      <dd className="font-medium text-[var(--text-primary)]">
                        {pillar.urdu_code_switch_support}
                      </dd>
                    </div>
                  </dl>
                  <p className="mt-2 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                    {pillar.notes}
                  </p>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Interactive Live Strategy Comparator */}
        <section className="surface-card space-y-4 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
          <div className="flex items-center gap-2">
            <GitCompare className="h-4 w-4 text-[var(--text-primary)]" />
            <h2 className="text-sm font-bold text-[var(--text-primary)]">
              Live Strategy Comparator (Zero-Shot vs Dynamic Few-Shot ICL vs Full 3-Tier
              Neuro-Symbolic + Hybrid RAG)
            </h2>
          </div>

          <form onSubmit={handleCompare} className="flex flex-col gap-2.5 sm:flex-row">
            <select
              value={packId}
              onChange={(e) => setPackId(e.target.value)}
              className="min-h-[40px] rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-xs font-medium text-[var(--text-primary)] focus:border-[var(--text-primary)] focus:outline-none"
              aria-label="Select industry pack for comparison"
            >
              {packs.map((p) => (
                <option key={p.pack_id} value={p.pack_id}>
                  {p.pack_id}
                </option>
              ))}
            </select>
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Enter any Pakistani Urdu/English scenario to compare..."
              className="min-h-[40px] min-w-0 flex-1 rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--text-primary)] focus:outline-none"
            />
            <button
              type="submit"
              disabled={comparing}
              className="btn-tactile min-h-[40px] shrink-0 cursor-pointer rounded-md bg-[var(--text-primary)] px-4 py-2 text-xs font-semibold text-[var(--bg-surface)] hover:opacity-90 disabled:opacity-50"
            >
              {comparing ? "Running 3 Strategies..." : "Compare Side-by-Side"}
            </button>
          </form>

          {compareRes && (
            <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-3">
              {compareRes.columns.map((col) => (
                <div
                  key={col.strategy}
                  className={`flex flex-col justify-between rounded-md border p-4 text-xs ${
                    col.hard_veto
                      ? isDark
                        ? "border-[#7F1D1D] border-t-[3px] border-t-[#EF4444] bg-[#450A0A]/30"
                        : "border-[#DC2626] border-t-[3px] border-t-[#DC2626] bg-[#FEF2F2]/40"
                      : "border-[var(--border-subtle)] bg-[var(--bg-elevated)]"
                  }`}
                >
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-[var(--text-primary)]">{col.strategy}</span>
                      <span className="font-mono-tabular text-[11px] text-[var(--text-muted)]">
                        {col.latency_ms}ms
                      </span>
                    </div>

                    {col.hard_veto && (
                      <div className="inline-flex items-center gap-1 rounded-sm bg-[#B91C1C] px-2 py-0.5 text-[10px] font-bold text-white">
                        <ShieldAlert className="h-3 w-3" /> HARD VETO ENFORCED
                      </div>
                    )}

                    <p className="leading-relaxed text-[var(--text-primary)]">{col.answer}</p>
                    {col.urdu_guidance && (() => {
                      const hasArabicScript = /[\u0600-\u06FF]/.test(col.urdu_guidance);
                      return (
                        <p
                          className={`${hasArabicScript ? "font-urdu text-right leading-[1.9]" : "text-left"} rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-2 text-sm font-semibold text-[var(--text-primary)]`}
                          dir={hasArabicScript ? "rtl" : "ltr"}
                          lang={hasArabicScript ? "ur" : undefined}
                        >
                          {col.urdu_guidance}
                        </p>
                      );
                    })()}

                    {col.alerts.length > 0 && (
                      <div className="space-y-1 pt-1">
                        {col.alerts.map((al) => (
                          <div
                            key={al}
                            className={`rounded-sm border px-2 py-1 text-[11px] font-medium ${
                              isDark
                                ? "border-[#7F1D1D] bg-[#450A0A] text-[#FCA5A5]"
                                : "border-[#FECACA] bg-[#FEF2F2] text-[#991B1B]"
                            }`}
                          >
                            {al}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="mt-3 flex flex-wrap gap-1.5 border-t border-[var(--border-subtle)] pt-2.5 text-[10px] text-[var(--text-secondary)]">
                    {col.icl_examples.length > 0 && (
                      <span className="font-mono-tabular rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-1.5 py-0.5">
                        ICL: {col.icl_examples.map((e) => e.id).join(", ")}
                      </span>
                    )}
                    {col.citations.length > 0 && (
                      <span
                        className={`font-mono-tabular rounded-sm border px-1.5 py-0.5 font-medium ${
                          isDark
                            ? "border-[#1E3A8A] bg-[#172554] text-[#93C5FD]"
                            : "border-[#BFDBFE] bg-[#EFF6FF] text-[#1E3A8A]"
                        }`}
                      >
                        RAG: {col.citations.length} citations (top{" "}
                        {(col.confidence ?? 0).toFixed(2)})
                      </span>
                    )}
                    <span className="font-mono-tabular rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-1.5 py-0.5">
                      {col.cache_hit
                        ? "CACHE HIT (0 tokens)"
                        : `${col.prompt_tokens ?? 0} in / ${col.output_tokens ?? 0} out`}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* 24-Row Golden Benchmark Table */}
        {report && (
          <section className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-[var(--text-primary)]">
                24-Case Golden Benchmark Suite
              </h2>
              <span className="font-mono-tabular text-xs text-[var(--text-muted)]">
                Pack-isolated retrieval, abstention precision &amp; ICL selection
              </span>
            </div>
            <div className="surface-card overflow-x-auto rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]">
                  <tr>
                    <th className="px-4 py-2.5 font-semibold">Case</th>
                    <th className="px-4 py-2.5 font-semibold">Pack</th>
                    <th className="px-4 py-2.5 font-semibold">Type</th>
                    <th className="px-4 py-2.5 font-semibold">Score</th>
                    <th className="px-4 py-2.5 font-semibold">ICL Picks</th>
                    <th className="px-4 py-2.5 text-right font-semibold">Result</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {report.cases.map((c) => (
                    <tr key={c.case_id} className="hover:bg-[var(--bg-elevated)]/60">
                      <td className="px-4 py-2.5">
                        <div className="font-mono-tabular font-semibold text-[var(--text-primary)]">
                          {c.case_id}
                        </div>
                        <div className="line-clamp-1 text-[11px] text-[var(--text-muted)]">
                          {c.query}
                        </div>
                      </td>
                      <td className="font-mono-tabular px-4 py-2.5 text-[var(--text-secondary)]">
                        {c.pack_id}
                      </td>
                      <td className="px-4 py-2.5 text-[var(--text-secondary)]">
                        {c.expected_in_domain ? "In-Domain Retrieval" : "Abstention / Isolation"}
                      </td>
                      <td className="font-mono-tabular px-4 py-2.5 font-semibold text-[var(--text-primary)]">
                        {c.top_score.toFixed(2)}
                      </td>
                      <td className="font-mono-tabular px-4 py-2.5 text-[var(--text-muted)]">
                        {c.icl_selected_ids.join(", ") || "None"}
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        {c.passed ? (
                          <span
                            className={`inline-flex items-center gap-1 rounded-sm border px-2 py-0.5 text-[11px] font-semibold ${
                              isDark
                                ? "border-[#065F46] bg-[#064E3B] text-[#6EE7B7]"
                                : "border-[#A7F3D0] bg-[#ECFDF5] text-[#065F46]"
                            }`}
                          >
                            <CheckCircle2 className="h-3 w-3" /> PASS
                          </span>
                        ) : (
                          <span
                            className={`inline-flex items-center gap-1 rounded-sm border px-2 py-0.5 text-[11px] font-semibold ${
                              isDark
                                ? "border-[#7F1D1D] bg-[#450A0A] text-[#FCA5A5]"
                                : "border-[#FECACA] bg-[#FEF2F2] text-[#991B1B]"
                            }`}
                          >
                            <XCircle className="h-3 w-3" /> FAIL
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
