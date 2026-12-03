-- Installed only by the local launcher, outside the deployable migrations.
CREATE TABLE local_dev.pairs (
    requester uuid PRIMARY KEY REFERENCES auth.users, maker uuid UNIQUE NOT NULL REFERENCES auth.users,
    CHECK(requester <> maker)
);

-- The ordinary allocator posts both legs first. For our designated table commission,
-- carry exactly the eligibility of the debited escrow fragment to its matching credit.
CREATE FUNCTION local_dev.inherit_commission_lot() RETURNS trigger LANGUAGE plpgsql
SET search_path = pg_catalog,pg_temp AS $$
BEGIN
    IF EXISTS (
        SELECT FROM economy.ledger_transfers t
        JOIN economy.journals j ON j.id=t.journal_id AND j.kind='settlement'
        JOIN economy.wallet_lots src ON src.id=NEW.debit_lot AND src.redeemable
        JOIN world.orders o ON o.escrow=t.from_account AND o.status='accepted'
        JOIN world.characters a ON a.id=o.requester
        JOIN world.characters b ON b.id=o.worker AND b.wallet=t.to_account
        JOIN local_dev.pairs p ON (p.requester,p.maker)=(a.owner_id,b.owner_id)
        WHERE t.id=NEW.transfer_id AND t.asset='COIN' AND o.note='LOCAL-E2E'
    ) THEN
        UPDATE economy.wallet_lots SET redeemable=true WHERE id=NEW.credit_lot;
    END IF;
    RETURN NEW;
END $$;
CREATE TRIGGER local_commission_eligibility AFTER INSERT ON economy.lot_movements
FOR EACH ROW EXECUTE FUNCTION local_dev.inherit_commission_lot();

CREATE FUNCTION local_dev.seed_pair(requester_id uuid,maker_id uuid) RETURNS void LANGUAGE plpgsql AS $$
DECLARE price bigint; commission bigint; fee bigint; j uuid;
BEGIN
    INSERT INTO local_dev.pairs VALUES(requester_id,maker_id) ON CONFLICT DO NOTHING;
    IF NOT FOUND THEN
        IF NOT EXISTS(SELECT FROM local_dev.pairs WHERE requester=requester_id AND maker=maker_id) THEN
            RAISE EXCEPTION 'local player pair mismatch';
        END IF;
        RETURN;
    END IF;
    SELECT base_units,base_units::bigint*fee_bps/10000 INTO STRICT commission,fee FROM world.game_reward('order.craft.table');
    SELECT base_units INTO STRICT price FROM world.game_reward('coupon.prototype');
    INSERT INTO economy.journals(kind) VALUES('transfer') RETURNING id INTO j;
    INSERT INTO economy.ledger_transfers(journal_id,asset,quantity,from_account,to_account,origin)
        SELECT j,'COIN',s.amount,a.id,c.wallet,'verified_game'
        FROM (VALUES (requester_id,commission),(maker_id,price-(commission-fee))) s(owner_id,amount)
        JOIN world.characters c USING(owner_id) CROSS JOIN economy.accounts a WHERE a.purpose='issuance';
END $$;
