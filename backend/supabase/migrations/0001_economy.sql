BEGIN;
CREATE SCHEMA economy;
REVOKE ALL ON SCHEMA economy FROM PUBLIC;
GRANT USAGE ON SCHEMA economy TO authenticated, service_role;

CREATE TABLE economy.assets (
    code text PRIMARY KEY,
    kind text NOT NULL CHECK (kind IN ('coin','item','coupon'))
);
CREATE TABLE economy.accounts (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id uuid REFERENCES auth.users(id) ON DELETE RESTRICT,
    purpose text NOT NULL CHECK (purpose IN ('wallet','issuance')),
    CHECK ((purpose = 'wallet') = (owner_id IS NOT NULL)),
    UNIQUE NULLS NOT DISTINCT (owner_id, purpose)
);
CREATE TABLE economy.economy_config (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    action text NOT NULL,
    effective_at timestamptz NOT NULL,
    asset text NOT NULL REFERENCES economy.assets(code),
    base_units integer NOT NULL CHECK (base_units > 0),
    multiplier numeric(8,4) NOT NULL CHECK (multiplier > 0),
    decay_step interval NOT NULL CHECK (decay_step > interval '0'),
    decay_factor numeric(6,5) NOT NULL CHECK (decay_factor > 0 AND decay_factor <= 1),
    max_age interval NOT NULL CHECK (max_age > interval '0'),
    daily_cap integer NOT NULL CHECK (daily_cap >= 0),
    UNIQUE (action, effective_at)
);

CREATE TABLE economy.claims (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
    request_id uuid NOT NULL,
    -- Merchant-wide transaction identity, independent of the submitter and provider.
    evidence_key text NOT NULL UNIQUE CHECK (evidence_key ~ '^[0-9a-f]{64}$'),
    provider text NOT NULL CHECK (provider = 'simulator'),
    action text NOT NULL,
    occurred_at timestamptz NOT NULL,
    accepted_at timestamptz NOT NULL,
    business_day date NOT NULL,
    config_id bigint NOT NULL REFERENCES economy.economy_config(id),
    awarded bigint NOT NULL CHECK (awarded >= 0),
    UNIQUE (owner_id, request_id)
);
CREATE INDEX claims_cap_lookup ON economy.claims (owner_id, business_day, action);

CREATE TABLE economy.journals (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    kind text NOT NULL CHECK (kind IN ('reward','transfer','consumption','exchange','reversal')),
    claim_id uuid UNIQUE REFERENCES economy.claims(id),
    reverses uuid UNIQUE REFERENCES economy.journals(id),
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    CHECK ((kind = 'reward') = (claim_id IS NOT NULL)),
    CHECK ((kind = 'reversal') = (reverses IS NOT NULL))
);
-- One row encodes both entries for one asset, so a half-posting cannot exist.
CREATE TABLE economy.ledger_transfers (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    journal_id uuid NOT NULL REFERENCES economy.journals(id),
    asset text NOT NULL REFERENCES economy.assets(code),
    from_account uuid NOT NULL REFERENCES economy.accounts(id),
    to_account uuid NOT NULL REFERENCES economy.accounts(id),
    quantity bigint NOT NULL CHECK (quantity > 0),
    CHECK (from_account <> to_account)
);
CREATE INDEX ledger_debits ON economy.ledger_transfers(from_account, asset);
CREATE INDEX ledger_credits ON economy.ledger_transfers(to_account, asset);

CREATE FUNCTION economy.protect_history() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
    RAISE EXCEPTION 'append_only';
END $$;
DO $$
DECLARE t text;
BEGIN
    FOREACH t IN ARRAY ARRAY['assets','accounts','economy_config','claims','journals','ledger_transfers']
    LOOP
        EXECUTE format('ALTER TABLE economy.%I ENABLE ROW LEVEL SECURITY', t);
        EXECUTE format('CREATE TRIGGER immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON economy.%I
                        FOR EACH STATEMENT EXECUTE FUNCTION economy.protect_history()', t);
    END LOOP;
END $$;
CREATE POLICY self_accounts ON economy.accounts FOR SELECT TO authenticated
    USING (owner_id = (SELECT auth.uid()));
CREATE POLICY self_claims ON economy.claims FOR SELECT TO authenticated
    USING (owner_id = (SELECT auth.uid()));
CREATE POLICY own_transfers ON economy.ledger_transfers FOR SELECT TO authenticated
    USING (EXISTS (SELECT FROM economy.accounts a
                   WHERE a.id IN (from_account, to_account) AND a.owner_id = (SELECT auth.uid())));
-- The journal header may also contain private operations; only own transfer lines are exposed.
REVOKE ALL ON ALL TABLES IN SCHEMA economy FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON economy.accounts, economy.claims, economy.ledger_transfers TO authenticated;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA economy FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION economy.reward_units(cfg economy.economy_config, age interval, used numeric)
RETURNS bigint LANGUAGE sql IMMUTABLE STRICT SET search_path = pg_catalog AS $$
    SELECT CASE WHEN age < interval '0' OR age > cfg.max_age THEN 0 ELSE
        greatest(0, least(cfg.daily_cap - used, floor(cfg.base_units * cfg.multiplier *
            power(cfg.decay_factor, floor(extract(epoch FROM age) /
                                          extract(epoch FROM cfg.decay_step))))))::bigint END;
$$;

CREATE FUNCTION economy.accept_simulated_meal(
    actor uuid, request_key uuid, proof_key text, event_time timestamptz
) RETURNS TABLE (claim_id uuid, credited bigint)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, economy AS $$
DECLARE
    cfg economy_config%ROWTYPE;
    prior claims%ROWTYPE;
    received timestamptz := statement_timestamp();
    today date := (received AT TIME ZONE 'Asia/Seoul')::date;
    used numeric;
    units bigint;
    wallet uuid;
    journal uuid;
    new_claim uuid;
BEGIN
    -- Serialize grants per owner, including retries with different receipt IDs.
    PERFORM pg_advisory_xact_lock(hashtextextended(actor::text, 0));
    SELECT * INTO prior FROM claims WHERE owner_id = actor AND request_id = request_key;
    IF FOUND THEN
        IF prior.evidence_key IS DISTINCT FROM proof_key OR prior.occurred_at IS DISTINCT FROM event_time THEN
            RAISE EXCEPTION 'request_payload_conflict';
        END IF;
        RETURN QUERY SELECT prior.id, prior.awarded;
        RETURN;
    END IF;
    SELECT * INTO STRICT cfg FROM economy_config
        WHERE action = 'meal.burger' AND effective_at <= received
        ORDER BY effective_at DESC LIMIT 1;
    IF event_time IS NULL OR event_time > received OR received - event_time > cfg.max_age THEN
        RAISE EXCEPTION 'invalid_evidence_time';
    END IF;
    SELECT coalesce(sum(c.awarded), 0) INTO used FROM claims c
        JOIN economy_config p ON p.id = c.config_id
        WHERE c.owner_id = actor AND c.business_day = today AND c.action = cfg.action AND p.asset = cfg.asset;
    units := reward_units(cfg, received - event_time, used);
    INSERT INTO claims(owner_id, request_id, evidence_key, provider, action, occurred_at,
                       accepted_at, business_day, config_id, awarded)
        VALUES (actor, request_key, proof_key, 'simulator', cfg.action, event_time,
                received, today, cfg.id, units)
        RETURNING id INTO new_claim;
    IF units > 0 THEN
        INSERT INTO accounts(owner_id, purpose) VALUES (actor, 'wallet') ON CONFLICT DO NOTHING;
        SELECT id INTO STRICT wallet FROM accounts WHERE owner_id = actor AND purpose = 'wallet';
        INSERT INTO journals(kind, claim_id) VALUES ('reward', new_claim) RETURNING id INTO journal;
        INSERT INTO ledger_transfers(journal_id, asset, from_account, to_account, quantity)
            SELECT journal, cfg.asset, a.id, wallet, units FROM accounts a WHERE a.purpose = 'issuance';
    END IF;
    RETURN QUERY SELECT new_claim, units;
END $$;

REVOKE ALL ON ALL FUNCTIONS IN SCHEMA economy FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION economy.accept_simulated_meal(uuid, uuid, text, timestamptz) TO service_role;
INSERT INTO economy.assets VALUES ('SIM_COIN','coin');
INSERT INTO economy.accounts(purpose) VALUES ('issuance');
INSERT INTO economy.economy_config(action, effective_at, asset, base_units, multiplier, decay_step,
                                  decay_factor, max_age, daily_cap)
VALUES ('meal.burger', '-infinity', 'SIM_COIN', 100, 1.2, interval '6 hours', 0.5, interval '1 day', 300);
COMMIT;
