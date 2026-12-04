# Geriatric Polypharmacy, Drug Interactions & Adherence Protocols (Pakistan OPD)

## 1. Geriatric Polypharmacy (>= 5 Concurrent Medications) Risk
Empirical tertiary OPD studies across Karachi, Lahore, and Islamabad report that up to **70% of elderly outpatients** take **five or more concurrent medications** (diabetes, hypertension, ischemic heart disease, arthritis, acid-peptic disease), while **60% to 75% exhibit non-adherence** due to complex timing schedules and low health literacy.
- **Clinical Mandate (`POLYPHARMACY_RISK`):** Whenever **5 or more distinct brand medications** are active in a consultation or brought in old handwritten parchis, issue a `warning` requiring structured medication reconciliation, elimination of duplicate therapeutic classes, and simplification onto a pictorial timing grid (Before Breakfast / Morning Sun / After Meal / Night Moon).
- **Mandatory Pictorial + Urdu Voice Counseling:** Elderly and low-literacy patients over 55 must receive enlarged high-contrast Urdu instructions and caregiver shareable guidance rather than English abbreviations (`BD`, `TDS`, `OD`, `AC`, `PC`, `HS`).

## 2. Anticoagulant + NSAID Hemorrhage Interaction (`DRUG_INTERACTION_BLEED_RISK`)
Co-administration of systemic anticoagulants or antiplatelets (`Warfarin`, `Loprin` 75mg aspirin, `Ascard`) together with NSAID painkillers (`Brufen` ibuprofen, `Voltaren` diclofenac, `Ponstan` mefenamic acid, `Synflex` naproxen, `Arinac`) causes life-threatening gastrointestinal bleeding, peptic ulcer perforation, and intracranial hemorrhage.
- **Hard Veto Protocol:** Any combination of `Warfarin`, `Loprin`, or `Ascard` with an NSAID triggers `hard_veto = True` (`severity = critical`). Instruct the clinician and patient to stop the NSAID immediately and substitute plain `Panadol` (paracetamol) if clinically appropriate.

## 3. Chronic Diabetes & Hypertension Brand Deduplication
- **Metformin brands:** `Glucophage` and `Neodipar` contain identical metformin; taking both causes lactic acidosis risk and GI distress.
- **Sulfonylurea brands:** `Getryl` and `Amaryl` contain identical glimepiride; double dosing triggers severe hypoglycemia.
- **Calcium Channel Blocker / Statin:** `Norvasc` and `Sofvasc` (amlodipine); `Lipitor` and `Atorva` (atorvastatin).
