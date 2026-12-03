BEGIN;
SET LOCAL search_path = world,economy,pg_catalog,pg_temp;

ALTER FUNCTION economy.allocate_transfer(economy.ledger_transfers)
    SET search_path = pg_catalog,economy,pg_temp;
ALTER FUNCTION economy.on_ledger_transfer()
    SET search_path = pg_catalog,economy,pg_temp;

ALTER TABLE world.spaces
    ADD COLUMN tile_width integer NOT NULL DEFAULT 16 CHECK (tile_width>0),
    ADD COLUMN tile_height integer NOT NULL DEFAULT 16 CHECK (tile_height>0);
ALTER TABLE economy.economy_config
    ADD COLUMN cooldown_seconds integer NOT NULL DEFAULT 0 CHECK (cooldown_seconds>=0);

-- Publish a new version while preserving the active reward and cap.
INSERT INTO economy.economy_config(action,effective_at,asset,base_units,multiplier,decay_step,
                                  decay_factor,max_age,daily_cap,cooldown_seconds)
SELECT action,statement_timestamp(),asset,base_units,multiplier,decay_step,decay_factor,max_age,daily_cap,30
FROM world.game_reward('gather.wood');

-- The DB input must be a real timestamp with a timezone, even for direct RPC callers.
CREATE FUNCTION world.input_timestamp(v jsonb) RETURNS timestamptz
LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
BEGIN
    IF jsonb_typeof(v) IS DISTINCT FROM 'string' OR
       (v #>> '{}') !~* '^[0-9]{4}-[0-9]{2}-[0-9]{2}T([01][0-9]|2[0-3]):[0-5][0-9](:[0-5][0-9]([.][0-9]+)?)?(Z|[+-][0-9]{2}:[0-9]{2})$'
    THEN RAISE EXCEPTION 'invalid_request'; END IF;
    RETURN (v #>> '{}')::timestamptz;
END $$;
REVOKE ALL ON FUNCTION world.input_timestamp(jsonb) FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION create_order(c characters,b jsonb) RETURNS jsonb LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
DECLARE d action_defs; cfg economy_config; o orders; escrow_id uuid; j uuid; fee bigint;
    expiry timestamptz := input_timestamp(b->'expires_at');
BEGIN
    IF NOT permitted(c,(b->>'space_id')::uuid,'act') THEN RAISE EXCEPTION 'not_permitted'; END IF;
    SELECT * INTO d FROM action_defs WHERE key=b->>'action_key' ORDER BY version DESC LIMIT 1;
    SELECT * INTO cfg FROM economy_config WHERE action=d.order_config AND effective_at<=statement_timestamp()
        ORDER BY effective_at DESC LIMIT 1;
    IF cfg.id IS NULL OR cfg.fee_bps IS NULL OR d.produces->0 IS DISTINCT FROM b->'target'
       OR jsonb_build_object('asset',cfg.asset,'quantity',cfg.base_units) IS DISTINCT FROM b->'reward'
       THEN RAISE EXCEPTION 'quote_mismatch'; END IF;
    fee := cfg.base_units::bigint*cfg.fee_bps/10000;
    IF fee<1 OR fee>=cfg.base_units THEN RAISE EXCEPTION 'invalid_quote'; END IF;
    IF expiry<=statement_timestamp() OR expiry>statement_timestamp()+interval '168 hours'
        THEN RAISE EXCEPTION 'invalid_expiry'; END IF;
    INSERT INTO accounts(purpose) VALUES('escrow') RETURNING id INTO escrow_id;
    INSERT INTO journals(kind) VALUES('escrow') RETURNING id INTO j;
    PERFORM move_asset(j,cfg.asset,c.wallet,escrow_id,cfg.base_units);
    INSERT INTO orders(requester,space_id,definition,target,reward,config_id,fee_bps,escrow,deposit,expires_at,note)
        VALUES(c.id,(b->>'space_id')::uuid,d.id,d.produces->0,b->'reward',cfg.id,cfg.fee_bps,
               escrow_id,j,expiry,b->>'note') RETURNING * INTO o;
    RETURN order_json(o);
END $$;

CREATE OR REPLACE FUNCTION create_gathering(c characters,b jsonb) RETURNS jsonb LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
DECLARE g gatherings; guest uuid; starts timestamptz:=input_timestamp(b->'starts_at');
BEGIN
    IF NOT permitted(c,(b->>'space_id')::uuid,'host') THEN RAISE EXCEPTION 'not_permitted'; END IF;
    IF starts<statement_timestamp() THEN RAISE EXCEPTION 'invalid_request'; END IF;
    INSERT INTO gatherings(space_id,host_character_id,title,starts_at,capacity)
        VALUES((b->>'space_id')::uuid,c.id,b->>'title',starts,(b->>'capacity')::int)
        RETURNING * INTO g;
    INSERT INTO participants VALUES(g.id,c.id,'joined');
    FOR guest IN SELECT value::uuid FROM jsonb_array_elements_text(b->'invitee_character_ids') LOOP
        IF NOT EXISTS(SELECT FROM characters WHERE id=guest AND town_id=c.town_id) THEN RAISE EXCEPTION 'invalid_invitee'; END IF;
        INSERT INTO participants VALUES(g.id,guest,'invited') ON CONFLICT DO NOTHING;
    END LOOP;
    RETURN gathering_json(g);
END $$;

CREATE OR REPLACE FUNCTION accept_order(c characters, oid uuid) RETURNS jsonb LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
DECLARE o orders;
BEGIN
    SELECT * INTO o FROM orders WHERE id=oid;
    IF NOT FOUND OR NOT permitted(c,o.space_id,'enter') THEN RAISE EXCEPTION 'not_found'; END IF;
    IF o.requester=c.id OR NOT permitted(c,o.space_id,'act') THEN RAISE EXCEPTION 'not_permitted'; END IF;
    UPDATE orders SET worker=c.id,status='accepted' WHERE id=oid AND status='opened' AND expires_at>clock_timestamp()
        RETURNING * INTO o;
    IF NOT FOUND THEN RAISE EXCEPTION 'order_already_accepted'; END IF;
    RETURN order_json(o);
END $$;

CREATE OR REPLACE FUNCTION place_item(c characters,s uuid,b jsonb) RETURNS jsonb LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
DECLARE p placements; j uuid; tile jsonb:=b->'tile'; tx numeric; ty numeric;
BEGIN
    IF NOT permitted(c,s,'place') THEN RAISE EXCEPTION 'not_permitted'; END IF;
    IF NOT EXISTS(SELECT FROM facilities WHERE asset=b->>'asset') THEN RAISE EXCEPTION 'invalid_asset'; END IF;
    IF jsonb_typeof(tile->'x') IS DISTINCT FROM 'number' OR jsonb_typeof(tile->'y') IS DISTINCT FROM 'number'
       OR (tile ? 'rotation' AND tile->'rotation' NOT IN ('0'::jsonb,'90'::jsonb,'180'::jsonb,'270'::jsonb))
    THEN RAISE EXCEPTION 'invalid_request'; END IF;
    tx:=(tile->>'x')::numeric;
    ty:=(tile->>'y')::numeric;
    IF trunc(tx)<>tx OR trunc(ty)<>ty OR NOT EXISTS (
        SELECT FROM spaces WHERE id=s AND tx>=0 AND ty>=0 AND tx<tile_width AND ty<tile_height
    ) THEN RAISE EXCEPTION 'invalid_request'; END IF;
    INSERT INTO placements(space_id,asset,x,y,rotation,owner_character_id)
        VALUES(s,b->>'asset',tx::int,ty::int,
            coalesce((tile->>'rotation')::numeric::int,0),c.id)
        ON CONFLICT(space_id,x,y) DO NOTHING RETURNING * INTO p;
    IF NOT FOUND THEN RAISE EXCEPTION 'tile_occupied'; END IF;
    INSERT INTO journals(kind) VALUES('transfer') RETURNING id INTO j;
    PERFORM move_asset(j,p.asset,c.wallet,(SELECT storage FROM spaces WHERE id=s),1);
    RETURN placement_json(p);
END $$;

-- run_action holds the character's wallet lock until commit. Its computed coin award already
-- accounts for every successful run in the KST business day, including partial awards.
-- Reject the entire transaction (items, XP, effect use and journal) on either limit.
CREATE FUNCTION world.guard_gather_reward() RETURNS trigger
LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
DECLARE
    rule text;
    cfg economy_config;
    last_gather timestamptz;
    retry_at timestamptz;
    remaining_seconds integer;
BEGIN
    SELECT coin_config INTO rule FROM action_defs WHERE id=NEW.definition AND key='gather.wood';
    IF rule IS NULL THEN RETURN NEW; END IF;
    cfg:=game_reward(rule);
    IF NOT EXISTS (SELECT FROM jsonb_array_elements(NEW.result->'produced') line WHERE line->>'asset'=cfg.asset) THEN
        retry_at:=date_trunc('day',NEW.completed_at,'Asia/Seoul') + interval '24 hours';
    ELSE
        SELECT max(r.completed_at) INTO last_gather FROM action_runs r JOIN action_defs d ON d.id=r.definition
        WHERE r.actor=NEW.actor AND d.key='gather.wood';
        retry_at:=last_gather + make_interval(secs=>cfg.cooldown_seconds);
    END IF;
    IF retry_at>NEW.completed_at THEN
        remaining_seconds:=greatest(1,ceil(extract(epoch FROM retry_at-clock_timestamp()))::integer);
        RAISE EXCEPTION 'rate_limited' USING HINT=remaining_seconds::text;
    END IF;
    RETURN NEW;
END $$;
CREATE TRIGGER enforce_gather_limits BEFORE INSERT ON world.action_runs
FOR EACH ROW EXECUTE FUNCTION world.guard_gather_reward();
REVOKE ALL ON FUNCTION world.guard_gather_reward() FROM PUBLIC,anon,authenticated,service_role;
COMMIT;
