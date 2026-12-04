# Industrial Field Inspection & Electrical Maintenance SOP

## 1. Mandatory Lockout-Tagout (LOTO) & Zero-Energy Hard Gate
No technician may open any medium-voltage (>400V) distribution panel, 500 kVA transformer enclosure, or industrial switchgear until:
1. Upstream breaker isolation is physically locked and tagged (`LOTO`).
2. Personal Protective Equipment (`PPE` — insulated gloves, arc-flash visor, dielectric boots) is verified visually or verbally.
3. Zero-energy voltage test passes (`0V` phase-to-phase and phase-to-ground).
Skipping LOTO or PPE is a **mandatory hard veto (`hard_veto`)** blocking work-order approval.

## 2. Transformer Thermal & Pressure Limits
- **Top-Oil Temperature Ceiling:** Maximum continuous operating limit for mineral-oil distribution transformers is **85°C**. Readings above 85°C require immediate load shedding, cooling fan inspection, and Dissolved Gas Analysis (DGA) escalation.
- **Discrepancy Protocol:** Any mismatch >5% between a technician's verbal reading and the calibrated gauge or thermal camera photo must halt maintenance sign-off.

## 3. Vendor Spare-Part & Maintenance Invoice Controls
Vendor invoices exceeding the approved plant rate-card by more than **15% (`invoice_variance_pct > 15`)** must be flagged for procurement supervisor review before ERP payment dispatch.
