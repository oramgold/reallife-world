BEGIN;
SET LOCAL search_path = economy, pg_catalog;
-- Exclude concurrent writes while installing the trigger and replaying history.
LOCK TABLE ledger_transfers IN SHARE ROW EXCLUSIVE MODE;
ALTER TABLE accounts DROP CONSTRAINT accounts_purpose_check,
    DROP CONSTRAINT accounts_owner_id_purpose_key,
    ADD CHECK (purpose IN ('wallet','issuance','escrow','fee','storage','sink'));
CREATE UNIQUE INDEX one_wallet_per_owner ON accounts(owner_id) WHERE purpose = 'wallet';
CREATE UNIQUE INDEX singleton_account ON accounts(purpose) WHERE purpose IN ('issuance','fee','sink');
INSERT INTO accounts(purpose) VALUES ('fee'),('sink');
ALTER TABLE journals DROP CONSTRAINT journals_kind_check,
    ADD CHECK (kind IN ('reward','transfer','consumption','exchange','reversal','escrow','settlement'));

INSERT INTO assets VALUES ('COIN','coin');
-- Settings belong to the same immutable, effective-dated config as the reward rates.
ALTER TABLE economy_config ADD COLUMN fee_bps integer CHECK (fee_bps BETWEEN 0 AND 10000),
    ADD COLUMN coupon_cost_cap_krw integer CHECK (coupon_cost_cap_krw >= 0),
    ADD COLUMN coupon_face_krw integer CHECK (coupon_face_krw > 0),
    ADD CONSTRAINT nonzero_order_shares CHECK (
        fee_bps IS NULL OR (base_units::bigint * fee_bps / 10000) BETWEEN 1 AND base_units-1
    );
INSERT INTO economy_config(action,effective_at,asset,base_units,multiplier,decay_step,
                           decay_factor,max_age,daily_cap,fee_bps,coupon_cost_cap_krw,coupon_face_krw)
VALUES ('order.craft.table','-infinity','COIN',100,1,'1 day',1,'1 day',300,2000,NULL,NULL),
       ('coupon.prototype','-infinity','COIN',2000,1,'1 day',1,'1 day',300,NULL,700,1000);

ALTER TABLE ledger_transfers ADD COLUMN origin text NOT NULL DEFAULT 'ordinary'
    CHECK (origin IN ('ordinary','verified_game','real_purchase','partner_bonus'));
CREATE TABLE wallet_lots (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    account_id uuid NOT NULL REFERENCES accounts,
    asset text NOT NULL REFERENCES assets,
    source_transfer bigint NOT NULL REFERENCES ledger_transfers,
    redeemable boolean NOT NULL CHECK (NOT redeemable OR asset <> 'SIM_COIN'),
    remaining bigint NOT NULL CHECK (remaining >= 0),
    -- For escrow fragments only. The original lot survives at zero balance.
    return_lot bigint REFERENCES wallet_lots
);
CREATE INDEX spend_lots ON wallet_lots(account_id,asset,redeemable,id) WHERE remaining > 0;
CREATE TABLE lot_movements (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    transfer_id bigint NOT NULL REFERENCES ledger_transfers,
    debit_lot bigint REFERENCES wallet_lots,
    credit_lot bigint NOT NULL REFERENCES wallet_lots,
    quantity bigint NOT NULL CHECK (quantity > 0)
);
CREATE INDEX movements_by_transfer ON lot_movements(transfer_id);
CREATE TRIGGER immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON lot_movements
    FOR EACH STATEMENT EXECUTE FUNCTION protect_history();

CREATE FUNCTION allocate_transfer(t ledger_transfers) RETURNS void
LANGUAGE plpgsql SET search_path = pg_catalog,economy AS $$
DECLARE
    sender text;
    receiver text;
    l wallet_lots;
    dest bigint;
    taken bigint;
    left_to_move bigint := t.quantity;
BEGIN
    SELECT purpose INTO STRICT sender FROM accounts WHERE id=t.from_account;
    SELECT purpose INTO STRICT receiver FROM accounts WHERE id=t.to_account;
    IF (SELECT kind FROM assets WHERE code=t.asset) <> 'coin' THEN RETURN; END IF;
    IF sender='issuance' THEN
        INSERT INTO wallet_lots(account_id,asset,source_transfer,redeemable,remaining)
            VALUES(t.to_account,t.asset,t.id,t.origin='verified_game' AND t.asset<>'SIM_COIN'
                   AND (SELECT claim_id IS NULL FROM journals WHERE id=t.journal_id),t.quantity)
            RETURNING id INTO dest;
        INSERT INTO lot_movements(transfer_id,credit_lot,quantity) VALUES(t.id,dest,t.quantity);
        RETURN;
    END IF;
    FOR l IN SELECT * FROM wallet_lots WHERE account_id=t.from_account AND asset=t.asset AND remaining>0
             ORDER BY redeemable,id FOR UPDATE LOOP
        taken := least(l.remaining,left_to_move);
        UPDATE wallet_lots SET remaining=remaining-taken WHERE id=l.id;
        IF sender='escrow' AND (SELECT kind FROM journals WHERE id=t.journal_id)='reversal' THEN
            UPDATE wallet_lots SET remaining=remaining+taken WHERE id=l.return_lot AND account_id=t.to_account
                RETURNING id INTO STRICT dest;
        ELSE
            INSERT INTO wallet_lots(account_id,asset,source_transfer,redeemable,remaining,return_lot)
                VALUES(t.to_account,t.asset,l.source_transfer,receiver='escrow' AND l.redeemable,
                       taken,CASE WHEN receiver='escrow' THEN l.id END) RETURNING id INTO dest;
        END IF;
        INSERT INTO lot_movements(transfer_id,debit_lot,credit_lot,quantity) VALUES(t.id,l.id,dest,taken);
        left_to_move := left_to_move-taken;
        EXIT WHEN left_to_move=0;
    END LOOP;
    IF left_to_move<>0 THEN RAISE EXCEPTION 'insufficient_balance'; END IF;
END $$;

CREATE FUNCTION on_ledger_transfer() RETURNS trigger LANGUAGE plpgsql
SECURITY DEFINER SET search_path = pg_catalog,economy AS $$
BEGIN
    PERFORM allocate_transfer(NEW);
    RETURN NEW;
END $$;
DO $$ DECLARE t ledger_transfers; BEGIN
    FOR t IN SELECT * FROM ledger_transfers ORDER BY id LOOP PERFORM allocate_transfer(t); END LOOP;
END $$;
CREATE TRIGGER allocate_coin_lots AFTER INSERT ON ledger_transfers
    FOR EACH ROW EXECUTE FUNCTION on_ledger_transfer();

CREATE VIEW wallet_lot_audit WITH (security_invoker=true) AS
WITH legs AS (
    SELECT to_account account_id,asset,quantity AS delta FROM ledger_transfers
    UNION ALL SELECT from_account,asset,-quantity FROM ledger_transfers
), ledger AS (
    SELECT account_id,asset,sum(delta) balance FROM legs GROUP BY account_id,asset
), lots AS (
    SELECT account_id,asset,sum(remaining) available,
           coalesce(sum(remaining) FILTER(WHERE redeemable),0) eligible
    FROM wallet_lots GROUP BY account_id,asset
)
SELECT account_id,asset,coalesce(balance,0) balance,coalesce(available,0) available,
       coalesce(eligible,0) eligible,
       coalesce(balance,0)=coalesce(available,0) AND coalesce(eligible,0)<=coalesce(available,0) AS valid
FROM ledger FULL JOIN lots USING(account_id,asset)
JOIN assets ON assets.code=asset JOIN accounts ON accounts.id=account_id
WHERE assets.kind='coin' AND accounts.purpose<>'issuance';

ALTER TABLE wallet_lots ENABLE ROW LEVEL SECURITY;
ALTER TABLE lot_movements ENABLE ROW LEVEL SECURITY;
CREATE POLICY own_lots ON wallet_lots FOR SELECT TO authenticated USING (
    account_id IN (SELECT id FROM accounts WHERE owner_id=(SELECT auth.uid()))
);
CREATE POLICY own_movements ON lot_movements FOR SELECT TO authenticated USING (
    EXISTS (SELECT FROM wallet_lots WHERE id IN (debit_lot,credit_lot))
);
REVOKE ALL ON wallet_lots,lot_movements,wallet_lot_audit FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON wallet_lots,lot_movements TO authenticated;
REVOKE ALL ON FUNCTION allocate_transfer(ledger_transfers),on_ledger_transfer()
    FROM PUBLIC,anon,authenticated,service_role;
COMMIT;
