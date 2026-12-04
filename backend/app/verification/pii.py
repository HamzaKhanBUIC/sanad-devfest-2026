from __future__ import annotations

import re

from pydantic import BaseModel, Field

CNIC_RE = re.compile(r"\b\d{5}-\d{7}-\d\b")
IBAN_RE = re.compile(r"\bPK\d{2}[A-Z0-9]{4}\d{16}\b", re.IGNORECASE)
PK_PHONE_RE = re.compile(r"(?<!\d)(?:\+92|0)3\d{2}[-\s]?\d{7}(?!\d)")
CARD_RE = re.compile(r"\b(?:\d{4}[-\s]?){3}\d{4}\b")
OTP_PIN_RE = re.compile(
    r"(?i)\b(otp|mpin|t-?pin|atm\s+pin|verification\s+code)\b([\s:=-]*(?:is|hai|code|number)?[\s:=-]*)(\d{4,6})\b"
)


class PiiRedactionResult(BaseModel):
    redacted_text: str
    masked_count: int = 0
    categories: list[str] = Field(default_factory=list)


def redact_pii(text: str) -> PiiRedactionResult:
    """Deterministically mask Pakistani CNIC, IBAN, mobile phone, OTP/MPIN, and card numbers."""
    masked = text
    total = 0
    categories: list[str] = []

    patterns: list[tuple[str, re.Pattern[str], str]] = [
        ("CNIC", CNIC_RE, "[REDACTED_CNIC]"),
        ("IBAN", IBAN_RE, "[REDACTED_IBAN]"),
        ("PHONE", PK_PHONE_RE, "[REDACTED_PHONE]"),
        ("CARD", CARD_RE, "[REDACTED_CARD]"),
        ("OTP", OTP_PIN_RE, r"\1\2[REDACTED_OTP]"),
    ]
    for category, regex, replacement in patterns:
        masked, count = regex.subn(replacement, masked)
        if count > 0:
            total += count
            categories.append(category)

    return PiiRedactionResult(
        redacted_text=masked,
        masked_count=total,
        categories=categories,
    )
