# Sanad (سند) — Design System & Institutional UI Specification

> **Design North Star:** Linear · Stripe · GOV.UK · Real Domain Terminals (DRAP OPD Clinics, SBP Banking Compliance Desks, Industrial SCADA HMIs, Statutory Legal Registries).
> **Mandate:** Verifiable clarity, institutional authority, bilingual Urdu/English legibility, and zero decorative AI slop.

---

## 1. Typography System

Loaded via `next/font/google` in `web/src/app/layout.tsx` and bound directly to CSS custom properties:

| Role | Font Family | CSS Variable | Weights | Usage Rules |
| --- | --- | --- | --- | --- |
| **UI & Headings** | `Plus Jakarta Sans` | `--font-sans` | `400, 500, 600, 700` | Default body, navigation, cards, forms, headings (`letter-spacing: -0.02em` on display titles). |
| **Technical & Audit** | `JetBrains Mono` | `--font-mono` | `400, 500, 600` | SHA-256 hashes, timestamps, dosages, PSI readings, latency ms, backend telemetry. Always pair with `.font-mono-tabular` (`font-variant-numeric: tabular-nums`). |
| **Urdu RTL** | `Noto Sans Arabic` | `--font-urdu` | `400, 500, 600, 700` | Urdu titles, care instructions, escalation steps, bilingual captions. Always pair with `.font-urdu` (`line-height: 1.85`) so diacritics and ascenders never clip. |

---

## 2. Platform Neutral Shell Palette

Sanad's default platform shell (`/`, `/studio`, `/eval`) is **architectural light** (`data-theme="light"`), with an optional high-contrast neutral charcoal mode (`data-theme="dark"`).

| Token | Architectural Light (Default) | High-Contrast Dark (`data-theme="dark"`) | Usage |
| --- | --- | --- | --- |
| `--bg-canvas` | `#FAFAFA` | `#111214` | Page background canvas |
| `--bg-surface` | `#FFFFFF` | `#181A1F` | Primary cards, top bar, panels |
| `--bg-elevated` | `#F4F4F5` | `#22252B` | Subtle nested wells, active tabs, status readouts |
| `--border-subtle` | `#E4E4E7` | `#2C3038` | Default `1px` hairline structural borders |
| `--border-strong` | `#D4D4D8` | `#3E4450` | Inputs, interactive buttons, hover borders |
| `--text-primary` | `#09090B` | `#F4F4F5` | Primary ink (`>= 15:1` contrast) |
| `--text-secondary` | `#3F3F46` | `#B4B8C2` | Secondary copy, nav links (`>= 7.5:1` contrast) |
| `--text-muted` | `#52525B` | `#9399A6` | Captions, metadata labels (`>= 5.3:1` contrast) |

### Accessibility & Contrast Guardrails
- **Minimum Contrast:** Every body text, table cell, input label, and badge MUST meet WCAG AA `>= 4.5:1` (never washed-out light gray text on white or muted dark gray on dark surfaces).
- **Non-Color Redundancy:** Every verification status (`VERIFIED`, `WARNING`, `HARD VETO`, `HUMAN REVIEW`) MUST combine color with explicit text labels and semantic icons so deaf, color-blind, and low-literacy users never rely on hue or audio alone.
- **Touch & Readability:** Interactive controls use `>= 36–44px` height in operator terminals and `>= 48x48px` touch targets on citizen pictorial action cards.

---

## 3. Strict Anti-AI-Slop Rules (Banned Patterns)

All Sanad web surfaces MUST strictly obey these prohibitions:

1. **No Dark Navy `#05070e` Default:** Never default the platform to generic dark-navy SaaS slop. Light architectural `#FAFAFA`/`#FFFFFF` is the default shell; industrial dark is reserved for SCADA (`field-ops`) and explicit dark-mode toggle (`#111214`).
2. **No Glowing Orbs or WebGL Blobs:** Zero plasma voice orbs, chromatic mesh shaders, or decorative 3D mouse-tilt cards. Audio state is shown with crisp tabular telemetry and restrained GPU-composited `.animate-eq-bar` bars.
3. **No Decorative Glassmorphism:** Zero `backdrop-filter: blur(...)` frosted cards over gradient meshes. Surfaces are opaque, flat, and separated by crisp `1px solid` hairline borders.
4. **No Sparkle Chrome:** Zero sparkle (`✨`) icons, "AI-Powered" pill badges, or marketing hype tags in application headers or workspaces.
5. **No Gradient Text:** Never apply `bg-clip-text text-transparent` gradients to headings, logos, or metrics.
6. **No Over-Rounding:** Cards, modals, buttons, and inputs use disciplined `6px–10px` radii (`rounded-md` / `rounded-lg`, `.surface-card` = `8px`). Never use `rounded-2xl` or `rounded-3xl` for structural panels.
7. **No Ghost-Shadow Cards:** Never combine `1px` borders with massive blurred drop shadows. Hierarchy comes from surface contrast, typographic weight, and hairline borders.
8. **No Colored Left-Stripe Borders:** Never use `border-l-4` accent stripes on alert or info cards. Use full `1px` hairline borders, structured status badges, and clean tinted callout surfaces.

---

## 4. Motion & Interaction Standards

- **Tactile Press (`.btn-tactile`):** `150ms ease` color/border transitions + `120ms cubic-bezier(0.23, 1, 0.32, 1)` press response (`:active { transform: scale(0.98); }`).
- **Audio Activity (`@keyframes eq-bar`):** Hardware-accelerated `scaleY` animation (`transform-origin: bottom center`) for active voice capture bars.
- **Reduced Motion:** `@media (prefers-reduced-motion: reduce)` halts keyframe motion and disables transform scaling while preserving crisp color state changes.

---

## 5. Institutional Portal Palettes (`web/src/lib/portal-themes.ts`)

Each industry portal opens into a dedicated institutional environment configured via `resolvePortalConfig(pack)`:

| Pack ID | Layout Variant | Surface Mode | Canvas / Surface | Sidebar | Primary Accent | Institution Standard |
| --- | --- | --- | --- | --- | --- | --- |
| `healthcare-pk` | `clinical` | Light | `#F8FAF9` / `#FFFFFF` | `#F0F5F2` (Ink `#0D1F18`) | `#0C5E44` (DRAP Clinical Emerald) | Ministry of Health / DRAP Clinical Standard |
| `banking-sbp` | `banking` | Light + Navy Rail | `#F6F7F9` / `#FFFFFF` | `#0F1C2E` (Ink `#F8FAFC`) | `#0D6E4F` (SBP Compliance Green) | State Bank of Pakistan Consumer Protection |
| `field-ops` | `scada` | Industrial Dark | `#121316` / `#1A1C21` | `#0D0E11` (Ink `#F4F4F5`) | `#EAB308` (Safety Yellow, Ink `#121316`) | HSE Permit-to-Work · Industrial SCADA |
| `legal-civic` | `legal` | Statutory Light | `#F9F9F9` / `#FFFFFF` | `#F3F2F2` (Ink `#111113`) | `#7F1D1D` (Judicial Burgundy) | Consumer Court · NEPRA · NCCIA Pakistan |
| *Custom Packs* (`agri-mandi`, `telecom-pta`, Studio) | `custom` | Light + Cobalt Rail | `#F8FAFC` / `#FFFFFF` | `#0F2942` (Ink `#F8FAFC`) | `#0F4C81` (Institutional Cobalt) | Dynamic Pack Studio Standard |

### Core Utility Classes (`web/src/app/globals.css`)
- `.surface-card` — Flat institutional container (`var(--bg-surface)`, `1px solid var(--border-subtle)`, `border-radius: 8px`, zero drop shadow).
- `.font-mono-tabular` — `JetBrains Mono` with `tabular-nums`.
- `.font-urdu` — `Noto Sans Arabic` with `line-height: 1.85`.
- `.btn-tactile` — Responsive button transitions with `scale(0.98)` press feedback.
- `.animate-eq-bar` — Subtle `scaleY` audio equalizer bar animation driven by `@keyframes eq-bar`.
