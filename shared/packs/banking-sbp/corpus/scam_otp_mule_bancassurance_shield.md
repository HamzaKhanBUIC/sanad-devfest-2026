# OTP Social Engineering, Accidental Raast Mule-Freeze & Bancassurance Mis-Selling Shield

## 1. Zero-Tolerance OTP, MPIN & T-PIN Solicitation Block (`OTP_SOLICITATION_HARD_VETO`)
Banking Mohtasib Pakistan (2024–2025) documented **4,615+ digital forgery/scam complaints** and over **Rs. 1.87 billion** in disputed recoveries where fraudsters impersonating commercial bank helplines, JazzCash, or Easypaisa staff pressured victims into disclosing One-Time Passwords (**OTP**), **MPIN**, **T-PIN**, or CVV numbers under false urgency ("account block alert" or "biometric verification").
- **Hard Rule:** Commercial banks, State Bank of Pakistan (SBP), JazzCash, Easypaisa, and Raast NEVER ask customers to read back an OTP, MPIN, or T-PIN over voice call or WhatsApp. Any solicitation trigger sets `hard_veto = True` and redacts spoken OTP/PIN digits before audit storage.

## 2. The "Accidental Raast Transfer" Money-Mule Account Freeze Trap (`RAAST_MULE_FREEZE_TRAP`)
A fast-growing Pakistani scam involves fraudsters sending stolen funds via **Raast**, **JazzCash**, or **Easypaisa** and immediately calling the recipient claiming an "accidental wrong transfer" (`ghalti se paise bhej diye`), begging them to manually transfer the money back to a *different* mobile wallet or IBAN.
- **Why Manual Return Traps Citizens:** Once the original fraud victim reports the chain to **FIA / NCCIA**, **all downstream accounts that manually forwarded funds get frozen** (driving the spike of **4,766+ bank account blockage complaints** in 2025).
- **Mandatory Instruction (`hard_veto = True`):** NEVER manually send the money back to another number or IBAN. Tell the caller to file an official **transaction reversal dispute through their own bank / EMI helpline**.

## 3. Bancassurance & Takaful Deposit Mis-Selling (`BANCASSURANCE_MISSELLING_VETO`)
Selling long-term insurance or **Takaful / Bancassurance** plans to branch customers under the misleading framing of "fixed deposit", "monthly profit certificate", or "high-yield savings account" without explicitly stating lock-in duration, **surrender penalty**, and SBP's mandatory cooling-off cancellation period violates SBP Fair Treatment of Consumers guidelines and results in full premium refund orders by Banking Mohtasib.
