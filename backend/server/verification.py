"""Trusted simulator harness. No user-facing transport or live reward issuer."""
import hashlib
import hmac
import json
from dataclasses import dataclass
from datetime import datetime
from typing import Protocol
from uuid import UUID

from psycopg import Connection


@dataclass(frozen=True)
class VerifiedEvent:
    action: str
    evidence_key: str
    occurred_at: datetime


class VerificationProvider(Protocol):
    def verify(self, evidence: object) -> VerifiedEvent: ...


@dataclass(frozen=True)
class SimulatedReceipt:
    merchant_id: str
    transaction_id: str  # Unique for the merchant across stores and dates.
    purchased_at: datetime


class ManualSimulator:
    def __init__(self, secret: bytes):
        if len(secret) < 32:
            raise ValueError("Use a dedicated test key of at least 32 bytes")
        self.secret = secret

    def verify(self, evidence: object) -> VerifiedEvent:
        if not isinstance(evidence, SimulatedReceipt):
            raise ValueError("Expected a simulated purchase")
        # IDs are case-sensitive. Preserve leading zeros and avoid delimiter collisions.
        ids = [evidence.merchant_id.strip(), evidence.transaction_id.strip()]
        if not all(ids) or evidence.purchased_at.utcoffset() is None:
            raise ValueError("Missing purchase identity or timezone")
        canonical = json.dumps(ids, ensure_ascii=False, separators=(",", ":")).encode()
        key = hmac.new(self.secret, canonical, hashlib.sha256).hexdigest()
        return VerifiedEvent("meal.burger", key, evidence.purchased_at)


def submit_simulation(db: Connection, actor: UUID, request_id: UUID,
                      provider: VerificationProvider, evidence: object) -> tuple[UUID, int]:
    event = provider.verify(evidence)
    if event.action != "meal.burger":
        raise ValueError("Unsupported simulated action")
    with db.transaction():
        return db.execute(
            "SELECT * FROM economy.accept_simulated_meal(%s, %s, %s, %s)",
            (actor, request_id, event.evidence_key, event.occurred_at),
        ).fetchone()
