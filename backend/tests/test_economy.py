import os
import unittest
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from threading import Barrier
from uuid import uuid4

import psycopg

from server.verification import ManualSimulator, SimulatedReceipt, submit_simulation


class EconomyTests(unittest.TestCase):
    def setUp(self):
        self.dsn = os.environ["TEST_DATABASE_URL"]
        self.db = psycopg.connect(self.dsn, autocommit=True)
        self.addCleanup(self.db.close)
        self.actor = self.new_user()
        self.provider = ManualSimulator(b"test-key-" * 4)
        self.receipt = SimulatedReceipt("test-burger", str(uuid4()), datetime.now(timezone.utc))

    def new_user(self):
        actor = uuid4()
        self.db.execute("INSERT INTO auth.users(id) VALUES (%s)", (actor,))
        return actor

    def submit(self, receipt=None, *, actor=None, request=None):
        with psycopg.connect(self.dsn, autocommit=True) as db:
            db.execute("SET ROLE service_role")
            return submit_simulation(db, actor or self.actor, request or uuid4(),
                                     self.provider, receipt or self.receipt)

    def test_burger_to_120_coins(self):
        claim, units = self.submit()
        self.assertEqual(units, 120)
        result = self.db.execute("""
            SELECT debit.purpose, credit.owner_id, l.asset, l.quantity, c.awarded
            FROM economy.claims c JOIN economy.journals j ON j.claim_id = c.id
            JOIN economy.ledger_transfers l ON l.journal_id = j.id
            JOIN economy.accounts debit ON l.from_account = debit.id
            JOIN economy.accounts credit ON l.to_account = credit.id WHERE c.id = %s
        """, (claim,)).fetchall()
        self.assertEqual(result, [("issuance", self.actor, "SIM_COIN", 120, 120)])
        # Read the wallet through its real RLS policy.
        with self.db.transaction():
            self.db.execute("SET LOCAL ROLE authenticated")
            self.db.execute("SELECT set_config('request.jwt.claim.sub', %s, true)", (str(self.actor),))
            balance = self.db.execute("""
                SELECT sum(CASE WHEN to_account = a.id THEN quantity ELSE -quantity END)
                FROM economy.accounts a JOIN economy.ledger_transfers l
                ON a.id IN (l.from_account, l.to_account)
            """).fetchone()[0]
        self.assertEqual(balance, 120)

    def test_formula_boundaries(self):
        examples = [("0 hours", 0, 120), ("5 hours 59 min", 0, 120),
                    ("6 hours", 0, 60), ("12 hours", 0, 30), ("24 hours", 0, 7),
                    ("25 hours", 0, 0), ("-1 hour", 0, 0), ("0 hours", 270, 30)]
        for age, used, expected in examples:
            with self.subTest(age=age, used=used):
                row = self.db.execute("""
                    SELECT economy.reward_units(c, %s::interval, %s)
                    FROM economy.economy_config c WHERE action = 'meal.burger'
                    ORDER BY effective_at LIMIT 1
                """, (age, used)).fetchone()
                self.assertEqual(row[0], expected)

    def test_owner_retry_and_conflicting_payload(self):
        request = uuid4()
        self.assertEqual(self.submit(request=request), self.submit(request=request))
        different = SimulatedReceipt("test-burger", "different", self.receipt.purchased_at)
        with self.assertRaisesRegex(psycopg.errors.RaiseException, "request_payload_conflict"):
            self.submit(different, request=request)

    def test_same_purchase_two_users(self):
        other_user = self.new_user()
        gate = Barrier(2)

        def award(actor):
            gate.wait(timeout=10)
            try:
                return self.submit(actor=actor)[1]
            except psycopg.errors.UniqueViolation as exc:
                self.assertEqual(exc.diag.constraint_name, "claims_evidence_key_key")
                return 0

        with ThreadPoolExecutor(2) as pool:
            self.assertEqual(sorted(pool.map(award, [self.actor, other_user])), [0, 120])

    def test_cap_under_concurrency(self):
        gate = Barrier(4)

        def grant(_):
            receipt = SimulatedReceipt("test-burger", str(uuid4()), self.receipt.purchased_at)
            gate.wait(timeout=10)
            return self.submit(receipt)[1]

        with ThreadPoolExecutor(4) as pool:
            self.assertEqual(sorted(pool.map(grant, range(4))), [0, 60, 120, 120])

    def test_expired_and_future_receipts(self):
        for hours in [-25, 1]:
            receipt = SimulatedReceipt("test-burger", str(uuid4()),
                                       self.receipt.purchased_at + timedelta(hours=hours))
            with self.assertRaisesRegex(psycopg.errors.RaiseException, "invalid_evidence_time"):
                self.submit(receipt)

    def test_transaction_rolls_back_all_effects(self):
        with self.assertRaisesRegex(ValueError, "abort"):
            with self.db.transaction():
                submit_simulation(self.db, self.actor, uuid4(), self.provider, self.receipt)
                raise ValueError("abort")
        self.assertEqual(self.db.execute("SELECT count(*) FROM economy.claims WHERE owner_id = %s",
                                         (self.actor,)).fetchone()[0], 0)
        self.assertEqual(self.submit()[1], 120)

    def test_ledger_immutable(self):
        self.submit()
        with self.assertRaisesRegex(psycopg.errors.RaiseException, "append_only"):
            self.db.execute("UPDATE economy.ledger_transfers SET quantity = quantity WHERE false")

    def test_other_user_cannot_read_or_mint(self):
        claim, _ = self.submit()
        other = self.new_user()
        with self.db.transaction():
            self.db.execute("SET LOCAL ROLE authenticated")
            self.db.execute("SELECT set_config('request.jwt.claim.sub', %s, true)", (str(other),))
            self.assertEqual(self.db.execute("SELECT * FROM economy.claims WHERE id = %s",
                                             (claim,)).fetchall(), [])
            self.assertEqual(self.db.execute("SELECT * FROM economy.ledger_transfers").fetchall(), [])
            with self.assertRaises(psycopg.errors.InsufficientPrivilege), self.db.transaction():
                self.db.execute("SELECT * FROM economy.accept_simulated_meal(%s,%s,%s,now())",
                                (other, uuid4(), "0" * 64))
