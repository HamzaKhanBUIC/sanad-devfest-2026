# WAPDA/DISCO Grid PTW & Solar Net-Metering DC Safety Manual

## 1. WAPDA / DISCO Feeder & Lineman Permit-to-Work (PTW) + Dual Earthing (`PTW_EARTHING_MISSING`)
Across Pakistani distribution companies (LESCO, IESCO, MEPCO, PESCO, K-Electric) and factory HT/LT panels, contractual and daily-wage linemen suffer fatal electrocutions from unexpected feeder re-energization and solar/generator **back-feed** whenever formal **Permit-to-Work (PTW)** and temporary earthing chains are skipped.
- **Hard Stop Rule (`hard_veto = True`):** Before touching any 11 kV / LT feeder, pole, transformer, or industrial grid panel, operator logs MUST explicitly confirm (a) issued **PTW** number, (b) zero-energy voltage verification (`0 V`), and (c) visible **local earthing / grounding** + insulated PPE. Missing PTW or earthing immediately blocks clearance.

## 2. Residential & Commercial Solar Net-Metering Fire & Contractor Fraud Audit (`SOLAR_DC_FIRE_HAZARD`)
Pakistan's solar boom has led to widespread contractor malpractice using under-rated DC cabling, omitted **DC Surge Protection Devices (SPD)**, missing **DC breakers/isolators**, lack of dedicated AC/DC **earthing**, or substituting uncertified **Grade-B / used panels** while billing for Tier-1 hardware or misreporting installed `solar_kw` capacity against NEPRA net-metering invoices.
- **Safety & Financial Gates:**
  - Any mention of solar or inverter installation alongside `no earthing`, `missing SPD`, `without breaker`, `used panel`, or `Grade B` triggers `hard_veto = True` (`SOLAR_DC_FIRE_HAZARD`).
  - Spoken promised `solar_kw` vs. inverter/net-metering schedule specs exceeding `5%` tolerance triggers `SPOKEN_VS_DOC_SOLAR_KW` (`hard_veto = True`).

## 3. Boiler High-Pressure Interlock (`boiler_pressure_psi > 150.0`)
SME textile, rice, and chemical factories must never operate pressurized steam headers above **150.0 PSI** (`hard_veto = True`). Safety relief valves, low-water cutoff switches, and certified boiler engineer sign-off are mandatory.
