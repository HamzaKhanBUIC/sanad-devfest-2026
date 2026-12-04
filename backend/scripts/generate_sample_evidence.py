from __future__ import annotations

from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT_DIR = Path(__file__).resolve().parents[2]
SAMPLES_DIR = ROOT_DIR / "shared" / "samples"


def _load_font(size: int, bold: bool = False) -> ImageFont.ImageFont:
    candidates = [
        "C:/Windows/Fonts/arialbd.ttf" if bold else "C:/Windows/Fonts/arial.ttf",
        "C:/Windows/Fonts/calibrib.ttf" if bold else "C:/Windows/Fonts/calibri.ttf",
        "C:/Windows/Fonts/consolab.ttf" if bold else "C:/Windows/Fonts/consola.ttf",
    ]
    for path in candidates:
        if Path(path).exists():
            return ImageFont.truetype(path, size)
    return ImageFont.load_default()


def _render_doc(
    out_path: Path,
    header_bg: str,
    badge: str,
    title: str,
    subtitle: str,
    lines: list[tuple[str, str]],
    footer: str,
) -> None:
    img = Image.new("RGB", (900, 620), "#F8FAFC")
    draw = ImageDraw.Draw(img)

    # Outer border & header band
    draw.rectangle([(16, 16), (884, 604)], outline="#CBD5E1", width=3)
    draw.rectangle([(16, 16), (884, 118)], fill=header_bg)

    f_badge = _load_font(18, bold=True)
    f_title = _load_font(28, bold=True)
    f_sub = _load_font(18, bold=False)
    f_key = _load_font(20, bold=True)
    f_val = _load_font(22, bold=False)
    f_foot = _load_font(16, bold=False)

    draw.text((38, 28), badge, fill="#F59E0B", font=f_badge)
    draw.text((38, 54), title, fill="#FFFFFF", font=f_title)
    draw.text((38, 90), subtitle, fill="#CBD5E1", font=f_sub)

    y = 148
    for label, value in lines:
        draw.rectangle([(36, y), (864, y + 66)], fill="#FFFFFF", outline="#E2E8F0", width=2)
        draw.text((52, y + 8), label, fill="#475569", font=f_key)
        draw.text((52, y + 34), value, fill="#0F172A", font=f_val)
        y += 82

    draw.line([(36, 548), (864, 548)], fill="#CBD5E1", width=2)
    draw.text((38, 562), footer, fill="#475569", font=f_foot)

    out_path.parent.mkdir(parents=True, exist_ok=True)
    img.save(out_path, format="PNG")


def generate_all() -> list[Path]:
    docs = [
        (
            "healthcare-pk.png",
            "#0F172A",
            "PREVIOUS CLINIC PARCHI (RX)",
            "Lahore Medical OPD — Prescription Slip",
            "Patient Record #OPD-4491 | Allergies: Penicillin Rash Noted",
            [
                ("Rx Item 1 (Antibiotic):", "Tab Augmentin 625mg BD (1+0+1) x 5 Days"),
                ("Rx Item 2 (PPI / Gastric):", "Cap Risek 20mg OD before breakfast"),
                ("Clinical Note:", "Dosage 625mg | Frequency: 2 times per day"),
                ("Allergy Alert on File:", "Prior Penicillin sensitivity / skin rash"),
            ],
            "Sample Evidence Document for Multimodal VLM Extraction Testing",
        ),
        (
            "banking-sbp.png",
            "#1E293B",
            "BANK SCHEDULE OF CHARGES",
            "Consumer Personal Finance — Official Term Sheet",
            "SBP BPRD Fair Treatment Disclosure Schedule",
            [
                ("Processing & Documentation Fee:", "3.5% non-refundable processing fee + FED"),
                ("Effective Annual Markup (APR):", "24.0% APR p.a. (Variable KIBOR + 4.5%)"),
                ("Cooling-Off Cancellation Window:", "7 Business Days from contract signing"),
                ("Early Settlement Terms:", "3.0% prepayment penalty in Year 1"),
            ],
            "Sample Evidence Document for SBP Compliance & Contradiction Testing",
        ),
        (
            "field-ops.png",
            "#0C4A6E",
            "PLANT GAUGE & VENDOR INVOICE",
            "500 kVA Distribution Transformer Inspection Sheet",
            "Asset Serial: TX-500-LHR-092 | Substation Bay 3",
            [
                ("Top-Oil Temperature Gauge:", "96.0 C (THERMAL ALARM > 85.0 C LIMIT)"),
                ("Safety Isolation Checklist:", "LOTO Pending | Zero-Energy Test Pending"),
                ("Vendor Invoice #8841 Total:", "PKR 62,000 (+37.8% invoice variance vs rate card)"),
                ("Approved Plant Rate Card:", "PKR 45,000 baseline maintenance allowance"),
            ],
            "Sample Evidence Document for Industrial Safety & Invoice Audit Testing",
        ),
        (
            "legal-civic.png",
            "#312E81",
            "LESCO UTILITY BILL & STAMP PAPER",
            "Civic Billing & Registered Tenancy Extract",
            "Consumer Reference ID: 14-11223-0987654",
            [
                ("LESCO Billed Electricity Units:", "940 kWh billed (Current Cycle)"),
                ("Tenancy Clause 4 — Security Deposit:", "PKR 150,000 paid via cross-cheque"),
                ("Tenancy Clause 7 — Notice Period:", "60 Days written mutual vacate notice"),
                ("Missing Field Attachment:", "Current Physical Meter Photo Not Attached"),
            ],
            "Sample Evidence Document for Utility & Tenancy Contradiction Testing",
        ),
    ]

    outputs: list[Path] = []
    for filename, bg, badge, title, sub, lines, footer in docs:
        out = SAMPLES_DIR / filename
        _render_doc(out, bg, badge, title, sub, lines, footer)
        outputs.append(out)
    return outputs


if __name__ == "__main__":
    paths = generate_all()
    for p in paths:
        print(f"Generated {p} ({p.stat().st_size} bytes)")
