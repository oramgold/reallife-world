BEGIN;
CREATE SCHEMA world;
REVOKE ALL ON SCHEMA world FROM PUBLIC;
SET LOCAL search_path = world,economy,pg_catalog,pg_temp;

CREATE TABLE towns(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL);
CREATE TABLE characters(
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(), owner_id uuid NOT NULL UNIQUE REFERENCES auth.users,
    town_id uuid NOT NULL REFERENCES towns, wallet uuid NOT NULL UNIQUE REFERENCES accounts
);
CREATE TABLE spaces(
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(), town_id uuid NOT NULL REFERENCES towns,
    name text NOT NULL, kind text NOT NULL, resident_permissions text[] NOT NULL,
    storage uuid NOT NULL UNIQUE REFERENCES accounts
);
CREATE TABLE space_grants(
    space_id uuid REFERENCES spaces, character_id uuid REFERENCES characters,
    permissions text[] NOT NULL, PRIMARY KEY(space_id,character_id)
);
CREATE TABLE facilities(asset text PRIMARY KEY REFERENCES assets, kind text NOT NULL);
CREATE TABLE placements(
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(), space_id uuid NOT NULL REFERENCES spaces,
    asset text NOT NULL REFERENCES assets, x integer NOT NULL, y integer NOT NULL,
    rotation integer NOT NULL DEFAULT 0 CHECK(rotation IN (0,90,180,270)),
    owner_character_id uuid REFERENCES characters, UNIQUE(space_id,x,y)
);
CREATE TABLE action_defs(
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(), key text NOT NULL, version integer NOT NULL,
    skill text, facility text, space_kinds text[] NOT NULL, consumes jsonb NOT NULL, produces jsonb NOT NULL,
    skill_xp text, base_xp integer NOT NULL CHECK(base_xp>=0), order_config text, coin_config text,
    UNIQUE(key,version)
);
CREATE TABLE food_rules(
    asset text PRIMARY KEY REFERENCES assets, multiplier integer NOT NULL CHECK(multiplier>=1),
    uses integer NOT NULL CHECK(uses>=0)
);
CREATE TABLE orders(
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(), requester uuid NOT NULL REFERENCES characters,
    worker uuid REFERENCES characters, space_id uuid NOT NULL REFERENCES spaces,
    definition uuid NOT NULL REFERENCES action_defs, target jsonb NOT NULL, reward jsonb NOT NULL,
    config_id bigint NOT NULL REFERENCES economy_config, fee_bps integer NOT NULL,
    escrow uuid NOT NULL UNIQUE REFERENCES accounts, deposit uuid NOT NULL REFERENCES journals,
    expires_at timestamptz NOT NULL, note text CHECK(length(note)<=140),
    status text NOT NULL DEFAULT 'opened' CHECK(status IN ('opened','accepted','fulfilled','cancelled','expired')),
    created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX expire_orders ON orders(expires_at) WHERE status IN ('opened','accepted');
CREATE TABLE gatherings(
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(), space_id uuid NOT NULL REFERENCES spaces,
    host_character_id uuid NOT NULL REFERENCES characters, title text NOT NULL CHECK(length(title)<=60),
    starts_at timestamptz NOT NULL, capacity integer NOT NULL CHECK(capacity BETWEEN 2 AND 12)
);
CREATE TABLE participants(
    gathering_id uuid REFERENCES gatherings, character_id uuid REFERENCES characters,
    state text NOT NULL CHECK(state IN ('invited','joined','declined')), PRIMARY KEY(gathering_id,character_id)
);
CREATE TABLE action_runs(
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(), actor uuid NOT NULL REFERENCES characters,
    definition uuid NOT NULL REFERENCES action_defs, space_id uuid NOT NULL REFERENCES spaces,
    order_id uuid REFERENCES orders, gathering_id uuid REFERENCES gatherings, result jsonb NOT NULL,
    completed_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX runs_by_actor_time ON action_runs(actor,completed_at);
ALTER TABLE orders ADD COLUMN delivered_run uuid UNIQUE REFERENCES action_runs;
CREATE TABLE character_skills(
    character_id uuid REFERENCES characters, skill text, xp bigint NOT NULL CHECK(xp>=0),
    PRIMARY KEY(character_id,skill)
);
CREATE TABLE effects(
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(), character_id uuid NOT NULL REFERENCES characters,
    source_asset text NOT NULL REFERENCES food_rules, multiplier integer NOT NULL CHECK(multiplier>=1),
    remaining_uses integer NOT NULL CHECK(remaining_uses>=0),
    sequence bigint GENERATED ALWAYS AS IDENTITY UNIQUE
);
CREATE TABLE command_receipts(
    actor uuid REFERENCES characters, command text, key uuid, request jsonb NOT NULL, result jsonb NOT NULL, failure text,
    PRIMARY KEY(actor,command,key)
);
CREATE TRIGGER immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON action_defs
    FOR EACH STATEMENT EXECUTE FUNCTION economy.protect_history();

INSERT INTO towns VALUES ('00000000-0000-4000-8000-000000000001','첫 마을');
INSERT INTO assets VALUES ('ITEM_WOOD','item'),('ITEM_TABLE','item'),('ITEM_STOVE','item'),
 ('ITEM_BENCH','item'),('ITEM_MEAL','item'),('ITEM_MEAL_BURGER','item');
INSERT INTO facilities VALUES ('ITEM_TABLE','table'),('ITEM_STOVE','stove'),('ITEM_BENCH','workbench');
INSERT INTO food_rules VALUES ('ITEM_MEAL',1,0),('ITEM_MEAL_BURGER',2,3);
INSERT INTO action_defs(key,version,facility,space_kinds,consumes,produces,skill_xp,base_xp,order_config,coin_config)
VALUES
 ('gather.wood',1,NULL,'{market}','[]','[{"asset":"ITEM_WOOD","quantity":1}]','foraging',5,NULL,'gather.wood'),
 ('craft.table',1,'workbench','{workshop}','[{"asset":"ITEM_WOOD","quantity":2}]','[{"asset":"ITEM_TABLE","quantity":1}]','woodwork',10,'order.craft.table',NULL),
 ('cook.meal',1,'stove','{kitchen}','[]','[{"asset":"ITEM_MEAL","quantity":1}]','cooking',5,NULL,NULL),
 ('meal.eat',1,NULL,'{kitchen,market,workshop,shop}','[{"asset":"ITEM_MEAL","quantity":1}]','[]',NULL,0,NULL,NULL);

INSERT INTO economy_config(action,effective_at,asset,base_units,multiplier,decay_step,decay_factor,max_age,daily_cap)
VALUES ('gather.wood','-infinity','COIN',25,1,'1 day',1,'1 day',300);

CREATE FUNCTION game_reward(rule_key text) RETURNS economy_config LANGUAGE sql STABLE SET search_path FROM CURRENT AS $$
    SELECT cfg FROM economy_config cfg WHERE action=rule_key AND effective_at<=statement_timestamp()
        ORDER BY effective_at DESC LIMIT 1
$$;

-- Protect item balances on the same account locks that serialize lot consumption.
CREATE FUNCTION move_asset(j uuid, asset_code text, src uuid, dst uuid, amount bigint)
RETURNS void LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
DECLARE have numeric;
BEGIN
    IF amount<=0 THEN RAISE EXCEPTION 'invalid_quantity'; END IF;
    PERFORM id FROM accounts WHERE id IN (src,dst) AND purpose NOT IN ('issuance','fee','sink')
        ORDER BY id FOR UPDATE;
    IF (SELECT purpose FROM accounts WHERE id=src)<>'issuance' THEN
        SELECT coalesce(sum(CASE WHEN to_account=src THEN quantity ELSE -quantity END),0)
        INTO have FROM ledger_transfers WHERE asset=asset_code AND src IN (from_account,to_account);
        IF have<amount THEN RAISE EXCEPTION 'insufficient_balance'; END IF;
    END IF;
    INSERT INTO ledger_transfers(journal_id,asset,from_account,to_account,quantity)
        VALUES(j,asset_code,src,dst,amount);
END $$;

DO $$
DECLARE spec record; store_id uuid; place_id uuid; j uuid;
BEGIN
    FOR spec IN SELECT * FROM (VALUES
      ('00000000-0000-4000-8000-000000000101'::uuid,'kitchen','공동 부엌·식당','ITEM_STOVE'),('00000000-0000-4000-8000-000000000102'::uuid,'market','시장·광장',NULL),
      ('00000000-0000-4000-8000-000000000103'::uuid,'workshop','공방','ITEM_BENCH'),('00000000-0000-4000-8000-000000000104'::uuid,'shop','집·빈 점포',NULL)
    ) s(id,kind,name,fixture) LOOP
        INSERT INTO accounts(purpose) VALUES ('storage') RETURNING id INTO store_id;
        INSERT INTO spaces(id,town_id,name,kind,storage,resident_permissions)
        SELECT spec.id,id,spec.name,spec.kind,store_id,
            CASE WHEN spec.kind='shop' THEN ARRAY['enter','act','place','host']
                 ELSE ARRAY['enter','act','host'] END FROM towns RETURNING id INTO place_id;
        IF spec.fixture IS NOT NULL THEN
            INSERT INTO journals(kind) VALUES('transfer') RETURNING id INTO j;
            PERFORM move_asset(j,spec.fixture,(SELECT id FROM accounts WHERE purpose='issuance'),store_id,1);
            INSERT INTO placements(space_id,asset,x,y) VALUES(place_id,spec.fixture,0,0);
        END IF;
        IF spec.kind='kitchen' THEN
            PERFORM move_asset(j,'ITEM_TABLE',(SELECT id FROM accounts WHERE purpose='issuance'),store_id,1);
            INSERT INTO placements(space_id,asset,x,y) VALUES(place_id,'ITEM_TABLE',1,0);
        END IF;
    END LOOP;
END $$;

CREATE FUNCTION enroll(owner uuid) RETURNS void LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
BEGIN
    INSERT INTO accounts(owner_id,purpose) VALUES(owner,'wallet') ON CONFLICT DO NOTHING;
    INSERT INTO characters(owner_id,town_id,wallet)
        SELECT owner,'00000000-0000-4000-8000-000000000001',id FROM accounts
        WHERE owner_id=owner AND purpose='wallet' ON CONFLICT DO NOTHING;
END $$;
CREATE FUNCTION enroll_new_user() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path FROM CURRENT AS $$
BEGIN PERFORM enroll(NEW.id); RETURN NEW; END $$;
CREATE TRIGGER enroll_in_town AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION enroll_new_user();
SELECT enroll(id) FROM auth.users;

CREATE FUNCTION permitted(c characters, s uuid, permission text) RETURNS boolean
LANGUAGE sql STABLE SET search_path FROM CURRENT AS $$
    SELECT EXISTS(SELECT FROM spaces p LEFT JOIN space_grants g ON g.space_id=p.id AND g.character_id=c.id
        WHERE p.id=s AND p.town_id=c.town_id
        AND permission=ANY(p.resident_permissions || coalesce(g.permissions,'{}'::text[])))
$$;
CREATE FUNCTION order_json(o orders) RETURNS jsonb LANGUAGE sql STABLE SET search_path FROM CURRENT AS $$
    SELECT jsonb_strip_nulls(jsonb_build_object('id',o.id,'status',o.status,'requester_character_id',o.requester,
        'worker_character_id',o.worker,'space_id',o.space_id,'action_key',(SELECT key FROM action_defs WHERE id=o.definition),
        'target',o.target,'reward',o.reward,'fee_bps',o.fee_bps,'expires_at',o.expires_at,'note',o.note,
        'escrowed',CASE WHEN o.status IN ('opened','accepted') THEN (o.reward->>'quantity')::bigint ELSE 0 END))
$$;
CREATE FUNCTION placement_json(p placements) RETURNS jsonb LANGUAGE sql STABLE SET search_path FROM CURRENT AS $$
    SELECT jsonb_strip_nulls(jsonb_build_object('id',p.id,'asset',p.asset,'tile',
        jsonb_build_object('x',p.x,'y',p.y,'rotation',p.rotation),'owner_character_id',p.owner_character_id,
        'facility_kind',(SELECT kind FROM facilities WHERE asset=p.asset)))
$$;
CREATE FUNCTION gathering_json(g gatherings) RETURNS jsonb LANGUAGE sql STABLE SET search_path FROM CURRENT AS $$
    SELECT to_jsonb(g)||jsonb_build_object('participants',coalesce((SELECT jsonb_agg(
        jsonb_build_object('character_id',character_id,'state',state) ORDER BY character_id)
        FROM participants WHERE gathering_id=g.id),'[]'::jsonb))
$$;
CREATE FUNCTION effect_json(e effects) RETURNS jsonb LANGUAGE sql IMMUTABLE AS $$
    SELECT jsonb_build_object('id',e.id,'kind','xp_boost','multiplier',e.multiplier,
        'remaining_uses',e.remaining_uses,'source_asset',e.source_asset)
$$;
CREATE FUNCTION create_order(c characters,b jsonb) RETURNS jsonb LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
DECLARE d action_defs; cfg economy_config; o orders; escrow_id uuid; j uuid; fee bigint;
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
    IF (b->>'expires_at')::timestamptz<=clock_timestamp() THEN RAISE EXCEPTION 'invalid_expiry'; END IF;
    INSERT INTO accounts(purpose) VALUES('escrow') RETURNING id INTO escrow_id;
    INSERT INTO journals(kind) VALUES('escrow') RETURNING id INTO j;
    PERFORM move_asset(j,cfg.asset,c.wallet,escrow_id,cfg.base_units);
    INSERT INTO orders(requester,space_id,definition,target,reward,config_id,fee_bps,escrow,deposit,expires_at,note)
        VALUES(c.id,(b->>'space_id')::uuid,d.id,d.produces->0,b->'reward',cfg.id,cfg.fee_bps,
               escrow_id,j,(b->>'expires_at')::timestamptz,b->>'note') RETURNING * INTO o;
    RETURN order_json(o);
END $$;
CREATE FUNCTION accept_order(c characters, oid uuid) RETURNS jsonb LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
DECLARE o orders;
BEGIN
    SELECT * INTO o FROM orders WHERE id=oid;
    IF NOT FOUND OR NOT permitted(c,o.space_id,'enter') THEN RAISE EXCEPTION 'not_found'; END IF;
    IF o.requester=c.id THEN RAISE EXCEPTION 'not_permitted'; END IF;
    UPDATE orders SET worker=c.id,status='accepted' WHERE id=oid AND status='opened' AND expires_at>clock_timestamp()
        RETURNING * INTO o;
    IF NOT FOUND THEN RAISE EXCEPTION 'order_already_accepted'; END IF;
    RETURN order_json(o);
END $$;
CREATE FUNCTION return_escrow(o orders, new_status text) RETURNS jsonb LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
DECLARE j uuid;
BEGIN
    INSERT INTO journals(kind,reverses) VALUES('reversal',o.deposit) RETURNING id INTO j;
    PERFORM move_asset(j,o.reward->>'asset',o.escrow,(SELECT wallet FROM characters WHERE id=o.requester),
                        (o.reward->>'quantity')::bigint);
    UPDATE orders SET status=new_status WHERE id=o.id RETURNING * INTO o;
    RETURN order_json(o);
END $$;
CREATE FUNCTION cancel_order(c characters,oid uuid) RETURNS jsonb LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
DECLARE o orders;
BEGIN
    SELECT * INTO o FROM orders WHERE id=oid FOR UPDATE;
    IF NOT FOUND OR NOT permitted(c,o.space_id,'enter') THEN RAISE EXCEPTION 'not_found'; END IF;
    IF o.requester<>c.id THEN RAISE EXCEPTION 'not_permitted'; END IF;
    IF o.status<>'opened' OR o.expires_at<=clock_timestamp() THEN RAISE EXCEPTION 'order_closed'; END IF;
    RETURN return_escrow(o,'cancelled');
END $$;
CREATE FUNCTION expire_due_orders() RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path FROM CURRENT AS $$
DECLARE o orders; n integer:=0;
BEGIN
    FOR o IN SELECT * FROM orders WHERE status IN ('opened','accepted') AND expires_at<=clock_timestamp()
             ORDER BY expires_at LIMIT 100 FOR UPDATE SKIP LOCKED LOOP
        PERFORM return_escrow(o,'expired');
        n:=n+1;
    END LOOP;
    RETURN n;
END $$;
CREATE FUNCTION deliver_order(c characters,oid uuid,run uuid) RETURNS jsonb LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
DECLARE o orders; r action_runs; requester_wallet uuid; j uuid; fee bigint; payout bigint; coin text;
BEGIN
    SELECT * INTO o FROM orders WHERE id=oid FOR UPDATE;
    IF NOT FOUND OR NOT permitted(c,o.space_id,'enter') THEN RAISE EXCEPTION 'not_found'; END IF;
    IF o.worker IS DISTINCT FROM c.id THEN RAISE EXCEPTION 'not_permitted'; END IF;
    IF o.status<>'accepted' OR o.expires_at<=clock_timestamp() THEN RAISE EXCEPTION 'order_closed'; END IF;
    SELECT * INTO r FROM action_runs WHERE id=run;
    IF NOT FOUND OR r.actor<>c.id OR r.order_id IS DISTINCT FROM o.id OR r.definition<>o.definition
       OR NOT (r.result->'produced' @> jsonb_build_array(o.target))
       THEN RAISE EXCEPTION 'invalid_delivery_run'; END IF;
    SELECT wallet INTO requester_wallet FROM characters WHERE id=o.requester;
    PERFORM id FROM accounts WHERE id IN (requester_wallet,c.wallet,o.escrow) ORDER BY id FOR UPDATE;
    coin:=o.reward->>'asset';
    fee:=(o.reward->>'quantity')::bigint*o.fee_bps/10000;
    payout:=(o.reward->>'quantity')::bigint-fee;
    INSERT INTO journals(kind) VALUES('settlement') RETURNING id INTO j;
    PERFORM move_asset(j,o.target->>'asset',c.wallet,requester_wallet,(o.target->>'quantity')::bigint);
    PERFORM move_asset(j,coin,o.escrow,c.wallet,payout);
    PERFORM move_asset(j,coin,o.escrow,(SELECT id FROM accounts WHERE purpose='fee'),fee);
    UPDATE orders SET status='fulfilled',delivered_run=r.id WHERE id=o.id RETURNING * INTO o;
    RETURN jsonb_build_object('order',order_json(o),'settlement',jsonb_build_object('journal_id',j,
        'worker_payout',jsonb_build_object('asset',coin,'quantity',payout),
        'fee',jsonb_build_object('asset',coin,'quantity',fee),'item_delivered',o.target));
END $$;

CREATE FUNCTION run_action(c characters,b jsonb) RETURNS jsonb LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
DECLARE
    s uuid:=(b->>'space_id')::uuid; place uuid:=(b->>'placement_id')::uuid;
    oid uuid:=(b->>'order_id')::uuid; gid uuid:=(b->>'gathering_id')::uuid;
    d action_defs; o orders; e effects; food food_rules; required_facility text; inputs jsonb; item jsonb;
    run uuid:=gen_random_uuid(); j uuid; output jsonb; used jsonb:='[]'; made jsonb:='[]'; xp jsonb:='[]';
    mult integer:=1; products jsonb; cfg economy_config; earned numeric; award bigint;
    day_start timestamptz:=date_trunc('day',statement_timestamp(),'Asia/Seoul');
BEGIN
    IF NOT permitted(c,s,'act') THEN RAISE EXCEPTION 'not_permitted'; END IF;
    IF oid IS NOT NULL THEN
        SELECT * INTO o FROM orders WHERE id=oid FOR UPDATE;
        IF o.worker IS DISTINCT FROM c.id THEN RAISE EXCEPTION 'not_permitted'; END IF;
        IF o.status<>'accepted' OR o.expires_at<=clock_timestamp() THEN RAISE EXCEPTION 'order_closed'; END IF;
    END IF;
    SELECT * INTO d FROM action_defs WHERE key=b->>'action_key' AND (oid IS NULL OR id=o.definition)
        ORDER BY version DESC LIMIT 1;
    IF NOT FOUND OR NOT (SELECT kind=ANY(d.space_kinds) FROM spaces WHERE id=s)
        THEN RAISE EXCEPTION 'invalid_action'; END IF;
    IF d.skill IS NOT NULL AND NOT EXISTS(SELECT FROM character_skills WHERE character_id=c.id AND skill=d.skill)
        THEN RAISE EXCEPTION 'missing_skill'; END IF;
    required_facility:=d.facility;
    IF gid IS NOT NULL THEN
        IF d.key<>'meal.eat' OR NOT EXISTS(SELECT FROM gatherings g JOIN participants p ON p.gathering_id=g.id
            WHERE g.id=gid AND g.space_id=s AND p.character_id=c.id AND p.state='joined'
                  AND g.starts_at<=clock_timestamp()) THEN RAISE EXCEPTION 'not_permitted'; END IF;
        required_facility:='table';
    END IF;
    IF (required_facility IS NOT NULL OR place IS NOT NULL) AND NOT EXISTS(
        SELECT FROM placements p JOIN facilities f ON f.asset=p.asset WHERE p.space_id=s
        AND (place IS NULL OR p.id=place) AND (required_facility IS NULL OR f.kind=required_facility))
        THEN RAISE EXCEPTION 'invalid_facility'; END IF;

    inputs:=coalesce(b->'inputs',d.consumes);
    IF jsonb_typeof(inputs)<>'array' THEN RAISE EXCEPTION 'invalid_inputs'; END IF;
    IF d.key='meal.eat' THEN
        SELECT * INTO food FROM food_rules WHERE asset=inputs->0->>'asset';
        IF NOT FOUND OR inputs<>jsonb_build_array(jsonb_build_object('asset',food.asset,'quantity',1))
            THEN RAISE EXCEPTION 'invalid_inputs'; END IF;
    ELSIF inputs<>d.consumes THEN RAISE EXCEPTION 'invalid_inputs';
    END IF;
    PERFORM id FROM accounts WHERE id=c.wallet FOR UPDATE;
    INSERT INTO journals(kind) VALUES('consumption') RETURNING id INTO j;
    FOR item IN SELECT value FROM jsonb_array_elements(inputs) LOOP
        PERFORM move_asset(j,item->>'asset',c.wallet,(SELECT id FROM accounts WHERE purpose='sink'),
                           (item->>'quantity')::bigint);
    END LOOP;
    products:=d.produces;
    IF d.coin_config IS NOT NULL THEN
        cfg:=game_reward(d.coin_config);
        IF cfg.id IS NULL THEN RAISE EXCEPTION 'invalid_action'; END IF;
        SELECT coalesce(sum((line->>'quantity')::bigint),0) INTO earned
        FROM action_runs r JOIN action_defs def ON def.id=r.definition
        CROSS JOIN LATERAL jsonb_array_elements(r.result->'produced') line
        WHERE r.actor=c.id AND def.coin_config=d.coin_config AND r.completed_at>=day_start
            AND r.completed_at<day_start+interval '24 hours' AND line->>'asset'=cfg.asset;
        award:=greatest(0,least(cfg.base_units,cfg.daily_cap-earned));
        IF award>0 THEN products:=products||jsonb_build_array(jsonb_build_object('asset',cfg.asset,'quantity',award)); END IF;
    END IF;
    FOR item IN SELECT value FROM jsonb_array_elements(products) LOOP
        PERFORM move_asset(j,item->>'asset',(SELECT id FROM accounts WHERE purpose='issuance'),c.wallet,
                           (item->>'quantity')::bigint);
    END LOOP;
    IF d.base_xp>0 THEN
        SELECT * INTO e FROM effects WHERE character_id=c.id AND remaining_uses>0 ORDER BY sequence LIMIT 1 FOR UPDATE;
        IF FOUND THEN
            mult:=e.multiplier; used:=jsonb_build_array(e.id);
            UPDATE effects SET remaining_uses=remaining_uses-1 WHERE id=e.id;
        END IF;
        INSERT INTO character_skills(character_id,skill,xp) VALUES(c.id,d.skill_xp,d.base_xp*mult)
            ON CONFLICT(character_id,skill) DO UPDATE SET xp=character_skills.xp+excluded.xp;
        xp:=jsonb_build_array(jsonb_build_object('skill',d.skill_xp,'amount',d.base_xp*mult,'multiplier',mult));
    END IF;
    IF food.uses>0 THEN
        INSERT INTO effects(character_id,source_asset,multiplier,remaining_uses)
            VALUES(c.id,food.asset,food.multiplier,food.uses) RETURNING * INTO e;
        made:=jsonb_build_array(effect_json(e));
    END IF;
    output:=jsonb_build_object('id',run,'status','completed','action_key',d.key,'consumed',inputs,
        'produced',products,'xp',xp,'effects_used',used,'effects_created',made,'journal_id',j);
    INSERT INTO action_runs VALUES(run,c.id,d.id,s,oid,gid,output,statement_timestamp());
    RETURN output;
END $$;
CREATE FUNCTION place_item(c characters,s uuid,b jsonb) RETURNS jsonb LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
DECLARE p placements; j uuid;
BEGIN
    IF NOT permitted(c,s,'place') THEN RAISE EXCEPTION 'not_permitted'; END IF;
    IF NOT EXISTS(SELECT FROM facilities WHERE asset=b->>'asset') THEN RAISE EXCEPTION 'invalid_asset'; END IF;
    INSERT INTO placements(space_id,asset,x,y,rotation,owner_character_id)
        VALUES(s,b->>'asset',(b#>>'{tile,x}')::int,(b#>>'{tile,y}')::int,
            coalesce((b#>>'{tile,rotation}')::int,0),c.id)
        ON CONFLICT(space_id,x,y) DO NOTHING RETURNING * INTO p;
    IF NOT FOUND THEN RAISE EXCEPTION 'tile_occupied'; END IF;
    INSERT INTO journals(kind) VALUES('transfer') RETURNING id INTO j;
    PERFORM move_asset(j,p.asset,c.wallet,(SELECT storage FROM spaces WHERE id=s),1);
    RETURN placement_json(p);
END $$;
CREATE FUNCTION create_gathering(c characters,b jsonb) RETURNS jsonb LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
DECLARE g gatherings; guest uuid;
BEGIN
    IF NOT permitted(c,(b->>'space_id')::uuid,'host') THEN RAISE EXCEPTION 'not_permitted'; END IF;
    INSERT INTO gatherings(space_id,host_character_id,title,starts_at,capacity)
        VALUES((b->>'space_id')::uuid,c.id,b->>'title',(b->>'starts_at')::timestamptz,(b->>'capacity')::int)
        RETURNING * INTO g;
    INSERT INTO participants VALUES(g.id,c.id,'joined');
    FOR guest IN SELECT value::uuid FROM jsonb_array_elements_text(b->'invitee_character_ids') LOOP
        IF NOT EXISTS(SELECT FROM characters WHERE id=guest AND town_id=c.town_id) THEN RAISE EXCEPTION 'invalid_invitee'; END IF;
        INSERT INTO participants VALUES(g.id,guest,'invited') ON CONFLICT DO NOTHING;
    END LOOP;
    RETURN gathering_json(g);
END $$;
CREATE FUNCTION join_gathering(c characters,gid uuid) RETURNS jsonb LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
DECLARE g gatherings; membership text;
BEGIN
    SELECT * INTO g FROM gatherings WHERE id=gid FOR UPDATE;
    IF NOT FOUND OR NOT permitted(c,g.space_id,'enter') THEN RAISE EXCEPTION 'not_found'; END IF;
    SELECT state INTO membership FROM participants WHERE gathering_id=gid AND character_id=c.id;
    IF membership='joined' THEN RETURN gathering_json(g); END IF;
    IF membership IS DISTINCT FROM 'invited' THEN RAISE EXCEPTION 'not_permitted'; END IF;
    IF (SELECT count(*) FROM participants WHERE gathering_id=gid AND state='joined')>=g.capacity
        THEN RAISE EXCEPTION 'gathering_full'; END IF;
    UPDATE participants SET state='joined' WHERE gathering_id=gid AND character_id=c.id;
    RETURN gathering_json(g);
END $$;

-- Keep the original domain result even after the order or effect has changed.
CREATE FUNCTION public.table_loop_command(op text, target uuid, body jsonb, request_key uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path FROM CURRENT AS $$
DECLARE c characters; receipt command_receipts; payload jsonb:=jsonb_build_array(target,body); result jsonb; fault text;
BEGIN
    SELECT * INTO c FROM characters WHERE owner_id=auth.uid();
    IF NOT FOUND THEN RAISE EXCEPTION 'unauthorized'; END IF;
    IF request_key IS NULL OR op IS NULL OR body IS NULL THEN RAISE EXCEPTION 'invalid_request'; END IF;
    PERFORM pg_advisory_xact_lock(hashtextextended(c.id::text||op||request_key::text,1));
    SELECT * INTO receipt FROM command_receipts WHERE actor=c.id AND command=op AND key=request_key;
    IF FOUND THEN
        IF receipt.request<>payload THEN RAISE EXCEPTION 'request_payload_conflict'; END IF;
        RETURN jsonb_build_object('replay',true,'data',receipt.result,'failure',receipt.failure);
    END IF;
    BEGIN
    CASE op
        WHEN 'createOrder' THEN result:=create_order(c,body);
        WHEN 'acceptOrder' THEN result:=accept_order(c,target);
        WHEN 'cancelOrder' THEN result:=cancel_order(c,target);
        WHEN 'deliverOrder' THEN result:=deliver_order(c,target,(body->>'action_run_id')::uuid);
        WHEN 'runAction' THEN result:=run_action(c,body);
        WHEN 'placeItem' THEN result:=place_item(c,target,body);
        WHEN 'createGathering' THEN result:=create_gathering(c,body);
        WHEN 'joinGathering' THEN result:=join_gathering(c,target);
        ELSE RAISE EXCEPTION 'invalid_request';
    END CASE;
    EXCEPTION WHEN raise_exception THEN
        -- Cache domain rejections; propagate infrastructure faults so safe retries remain possible.
        IF SQLERRM NOT IN ('not_permitted','not_found','order_closed','order_already_accepted',
            'invalid_inputs','insufficient_balance','invalid_request','invalid_action','missing_skill',
            'quote_mismatch','invalid_quote','invalid_delivery_run','invalid_expiry','invalid_facility',
            'invalid_asset','invalid_invitee','tile_occupied','gathering_full') THEN RAISE; END IF;
        fault:=SQLERRM;
    END;
    INSERT INTO command_receipts VALUES(c.id,op,request_key,payload,coalesce(result,'null'::jsonb),fault);
    RETURN jsonb_build_object('replay',false,'data',result,'failure',fault);
END $$;

CREATE FUNCTION balances(c characters) RETURNS TABLE(asset text,kind text,total numeric,redeemable numeric,escrowed numeric)
LANGUAGE sql STABLE SET search_path FROM CURRENT AS $$
    WITH net AS (
        SELECT l.asset,sum(CASE WHEN to_account=c.wallet THEN quantity ELSE -quantity END) qty
        FROM ledger_transfers l WHERE c.wallet IN (from_account,to_account) GROUP BY l.asset
    ), held AS (
        SELECT reward->>'asset' asset,sum((reward->>'quantity')::bigint) qty FROM orders
        WHERE requester=c.id AND status IN ('opened','accepted') GROUP BY 1
    )
    SELECT a.code,a.kind,coalesce(n.qty,0),coalesce((SELECT sum(remaining) FROM wallet_lots l
        WHERE l.asset=a.code AND l.account_id=c.wallet AND l.redeemable),0),coalesce(h.qty,0)
    FROM assets a LEFT JOIN net n ON n.asset=a.code LEFT JOIN held h ON h.asset=a.code
    WHERE n.qty IS NOT NULL OR h.qty IS NOT NULL OR a.kind='coin'
$$;
CREATE FUNCTION public.table_loop_read(op text,target uuid,params jsonb) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path FROM CURRENT AS $$
DECLARE c characters; o orders; s spaces; result jsonb; page_size integer:=coalesce((params->>'limit')::int,30);
    cursor_value text:=params->>'cursor';
BEGIN
    SELECT * INTO c FROM characters WHERE owner_id=auth.uid();
    IF NOT FOUND THEN RAISE EXCEPTION 'unauthorized'; END IF;
    IF page_size NOT BETWEEN 1 AND 100 THEN RAISE EXCEPTION 'invalid_request'; END IF;
    CASE op
    WHEN 'getWallet' THEN
        SELECT jsonb_build_object('balances',(SELECT jsonb_agg(to_jsonb(b) ORDER BY asset) FROM balances(c) b),
           'cursor',coalesce(max(id),0)::text) INTO result FROM ledger_transfers WHERE c.wallet IN (from_account,to_account);
    WHEN 'getInventory' THEN
        SELECT jsonb_build_object('items',coalesce(jsonb_agg(jsonb_build_object('asset',asset,'quantity',total)
            ORDER BY asset),'[]')) INTO result FROM balances(c) WHERE kind='item' AND total>0;
    WHEN 'listEffects' THEN
        SELECT jsonb_build_object('items',coalesce(jsonb_agg(effect_json(e) ORDER BY sequence),'[]'))
            INTO result FROM effects e WHERE character_id=c.id AND remaining_uses>0;
    WHEN 'listWalletEntries' THEN
        WITH page AS (
            SELECT l.id,jsonb_build_object('id',l.id::text,'journal_id',j.id,'kind',j.kind,'asset',l.asset,
                'quantity',l.quantity,'direction',CASE WHEN l.to_account=c.wallet THEN 'in' ELSE 'out' END,
                'redeemable_part',coalesce((SELECT sum(m.quantity) FROM lot_movements m JOIN wallet_lots w
                    ON w.id=CASE WHEN l.to_account=c.wallet THEN m.credit_lot ELSE m.debit_lot END
                    WHERE m.transfer_id=l.id AND w.redeemable),0),'created_at',j.created_at) entry
            FROM ledger_transfers l JOIN journals j ON l.journal_id=j.id WHERE c.wallet IN (l.from_account,l.to_account)
            AND (cursor_value IS NULL OR l.id<cursor_value::bigint) ORDER BY l.id DESC LIMIT page_size+1
        ), visible AS (SELECT * FROM page ORDER BY id DESC LIMIT page_size)
        SELECT jsonb_build_object('items',coalesce(jsonb_agg(entry ORDER BY id DESC),'[]'),
            'next_cursor',CASE WHEN (SELECT count(*) FROM page)>page_size THEN min(id)::text END) INTO result FROM visible;
    WHEN 'listOrders' THEN
        WITH page AS (
            SELECT ord.id,order_json(ord) entry FROM orders ord JOIN spaces sp ON sp.id=ord.space_id
            WHERE sp.town_id=c.town_id AND permitted(c,sp.id,'enter')
              AND (params->>'town_id' IS NULL OR sp.town_id=(params->>'town_id')::uuid)
              AND (params->>'status' IS NULL OR ord.status=params->>'status')
              AND (NOT coalesce((params->>'mine')::boolean,false) OR c.id IN (ord.requester,ord.worker))
              AND (cursor_value IS NULL OR ord.id<cursor_value::uuid) ORDER BY ord.id DESC LIMIT page_size+1
        ), visible AS (SELECT * FROM page ORDER BY id DESC LIMIT page_size)
        SELECT jsonb_build_object('items',coalesce(jsonb_agg(entry ORDER BY id DESC),'[]'),
            'next_cursor',CASE WHEN (SELECT count(*) FROM page)>page_size THEN min(id::text) END) INTO result FROM visible;
    WHEN 'getOrder' THEN
        SELECT * INTO o FROM orders WHERE id=table_loop_read.target;
        IF NOT FOUND OR NOT permitted(c,o.space_id,'enter') THEN RAISE EXCEPTION 'not_found'; END IF;
        result:=order_json(o);
    WHEN 'getSpace' THEN
        SELECT * INTO s FROM spaces WHERE id=target;
        IF NOT FOUND OR NOT permitted(c,s.id,'enter') THEN RAISE EXCEPTION 'not_found'; END IF;
        result:=jsonb_build_object('id',s.id,'town_id',s.town_id,'name',s.name,'kind',s.kind,
          'permissions',ARRAY(SELECT p FROM unnest(ARRAY['enter','act','place','host','lease']) p WHERE permitted(c,s.id,p)),
          'placements',(SELECT coalesce(jsonb_agg(placement_json(p) ORDER BY id),'[]') FROM placements p WHERE space_id=s.id));
    WHEN 'listActionDefs' THEN
        WITH latest AS (SELECT DISTINCT ON (key) * FROM action_defs ORDER BY key,version DESC)
        SELECT jsonb_build_object('items',coalesce(jsonb_agg(jsonb_build_object('id',d.id,'key',d.key,'version',d.version,
            'requires',jsonb_build_object('skill',d.skill,'facility',d.facility),'consumes',d.consumes,'produces',d.produces || CASE WHEN (game_reward(d.coin_config)).id IS NULL THEN '[]'::jsonb
                ELSE jsonb_build_array(jsonb_build_object('asset',(game_reward(d.coin_config)).asset,
                                                         'quantity',(game_reward(d.coin_config)).base_units)) END,
            'base_xp',d.base_xp,'grants_effect',d.key='meal.eat') ORDER BY d.key),'[]')) INTO result FROM latest d
        WHERE (d.skill IS NULL OR EXISTS(SELECT FROM character_skills WHERE character_id=c.id AND skill=d.skill))
          AND EXISTS(SELECT FROM spaces sp WHERE (params->>'space_id' IS NULL OR sp.id=(params->>'space_id')::uuid)
            AND permitted(c,sp.id,'act') AND sp.kind=ANY(d.space_kinds)
            AND (d.facility IS NULL OR EXISTS(SELECT FROM placements p JOIN facilities f USING(asset)
                                              WHERE p.space_id=sp.id AND f.kind=d.facility)));
    ELSE RAISE EXCEPTION 'invalid_request';
    END CASE;
    RETURN result;
END $$;

CREATE FUNCTION my_character() RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path FROM CURRENT AS $$
    SELECT id FROM characters WHERE owner_id=auth.uid()
$$;
CREATE FUNCTION my_town() RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path FROM CURRENT AS $$
    SELECT town_id FROM characters WHERE owner_id=auth.uid()
$$;
CREATE FUNCTION can_enter(s uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path FROM CURRENT AS $$
    SELECT permitted(c,s,'enter') FROM characters c WHERE owner_id=auth.uid()
$$;
CREATE FUNCTION in_gathering(g uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path FROM CURRENT AS $$
    SELECT EXISTS(SELECT FROM participants WHERE gathering_id=g AND character_id=my_character())
$$;

DO $$ DECLARE t record; BEGIN
    FOR t IN SELECT tablename FROM pg_tables WHERE schemaname='world' LOOP
        EXECUTE format('ALTER TABLE world.%I ENABLE ROW LEVEL SECURITY',t.tablename);
    END LOOP;
END $$;
CREATE POLICY town_read ON towns FOR SELECT USING(id=my_town());
CREATE POLICY character_read ON characters FOR SELECT USING(owner_id=auth.uid());
CREATE POLICY space_read ON spaces FOR SELECT USING(can_enter(id));
CREATE POLICY grant_read ON space_grants FOR SELECT USING(character_id=my_character());
CREATE POLICY facility_read ON facilities FOR SELECT USING(auth.uid() IS NOT NULL);
CREATE POLICY placement_read ON placements FOR SELECT USING(can_enter(space_id));
CREATE POLICY def_read ON action_defs FOR SELECT USING(auth.uid() IS NOT NULL);
CREATE POLICY food_read ON food_rules FOR SELECT USING(auth.uid() IS NOT NULL);
CREATE POLICY order_read ON orders FOR SELECT USING(can_enter(space_id));
CREATE POLICY run_read ON action_runs FOR SELECT USING(actor=my_character());
CREATE POLICY skill_read ON character_skills FOR SELECT USING(character_id=my_character());
CREATE POLICY effect_read ON effects FOR SELECT USING(character_id=my_character());
CREATE POLICY gathering_read ON gatherings FOR SELECT USING(in_gathering(id));
CREATE POLICY participant_read ON participants FOR SELECT USING(in_gathering(gathering_id));
CREATE POLICY receipt_read ON command_receipts FOR SELECT USING(actor=my_character());
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA world FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON ALL TABLES IN SCHEMA world FROM PUBLIC,anon,authenticated,service_role;
GRANT USAGE ON SCHEMA world TO authenticated,service_role;
GRANT SELECT ON ALL TABLES IN SCHEMA world TO authenticated;
GRANT EXECUTE ON FUNCTION my_character(),my_town(),can_enter(uuid),in_gathering(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION expire_due_orders() TO service_role;
REVOKE ALL ON FUNCTION public.table_loop_command(text,uuid,jsonb,uuid),public.table_loop_read(text,uuid,jsonb)
    FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.table_loop_command(text,uuid,jsonb,uuid),public.table_loop_read(text,uuid,jsonb)
    TO authenticated;
DO $$ BEGIN
    IF EXISTS(SELECT FROM pg_extension WHERE extname='pg_cron') THEN
        PERFORM cron.schedule('table-loop-expiry','* * * * *','SELECT world.expire_due_orders()');
    END IF;
END $$;
COMMIT;
