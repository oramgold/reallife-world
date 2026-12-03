BEGIN;
CREATE SCHEMA rewards;
REVOKE ALL ON SCHEMA rewards FROM PUBLIC,anon,authenticated;
SET LOCAL search_path = rewards,economy,world,pg_catalog,pg_temp;

CREATE TABLE uploads (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id uuid NOT NULL REFERENCES auth.users,
    mime text NOT NULL CHECK (mime IN ('image/jpeg','image/png','image/webp')),
    created_at timestamptz NOT NULL DEFAULT statement_timestamp(),
    expires_at timestamptz NOT NULL DEFAULT statement_timestamp()+interval '15 minutes'
);
CREATE INDEX uploads_rate ON uploads(owner_id,created_at);
CREATE TABLE submissions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id uuid NOT NULL REFERENCES auth.users,
    upload_id uuid NOT NULL UNIQUE REFERENCES uploads,
    action text NOT NULL CHECK (action IN ('meal.burger','meal.cafe','walk.steps')),
    accepted_at timestamptz NOT NULL DEFAULT statement_timestamp(),
    status text NOT NULL DEFAULT 'pending_verification' CHECK(status IN ('pending_verification','approved','rejected','cancelled')),
    partner text, reference text,
    UNIQUE(partner,reference), CHECK ((partner IS NULL)=(reference IS NULL))
);
CREATE INDEX submissions_owner ON submissions(owner_id,id);
CREATE TABLE partner_events (
    partner text, event_id text, event_type text NOT NULL, reference text NOT NULL, occurred_at timestamptz NOT NULL,
    PRIMARY KEY(partner,event_id)
);
CREATE INDEX events_reference ON partner_events(partner,reference,event_type);
CREATE TABLE claim_effects (
    claim_id uuid PRIMARY KEY REFERENCES economy.claims, effect_id uuid NOT NULL UNIQUE REFERENCES world.effects
);
CREATE TABLE recoveries (
    claim_id uuid PRIMARY KEY REFERENCES economy.claims, outstanding bigint NOT NULL CHECK(outstanding>=0)
);
CREATE TABLE offers (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(), title text NOT NULL, partner text NOT NULL,
    rule text NOT NULL, unit_cost_krw integer NOT NULL CHECK(unit_cost_krw>0),
    budget_remaining bigint NOT NULL CHECK(budget_remaining>=0), storage_account uuid NOT NULL UNIQUE REFERENCES accounts,
    coupon_asset text NOT NULL REFERENCES assets, expires_at timestamptz
);
CREATE TABLE coupon_units (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(), offer_id uuid NOT NULL REFERENCES offers,
    -- Local prototype serial. Issuance turns it into the owner's test code.
    UNIQUE(offer_id,id)
);
CREATE TABLE redemptions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(), owner_id uuid NOT NULL REFERENCES auth.users,
    offer_id uuid NOT NULL REFERENCES offers, unit_id uuid NOT NULL UNIQUE,
    FOREIGN KEY(offer_id,unit_id) REFERENCES coupon_units(offer_id,id),
    config_id bigint NOT NULL REFERENCES economy_config, cost_krw integer NOT NULL,
    escrow uuid NOT NULL UNIQUE REFERENCES accounts, reservation uuid NOT NULL UNIQUE REFERENCES journals,
    status text NOT NULL DEFAULT 'reserved' CHECK(status IN ('reserved','issued','used')),
    created_at timestamptz NOT NULL DEFAULT statement_timestamp()
);
CREATE INDEX own_reservations ON redemptions(owner_id,status);
CREATE INDEX issue_queue ON redemptions(created_at) WHERE status='reserved';

ALTER TABLE economy.claims DROP CONSTRAINT claims_provider_check,
    ADD CHECK(provider IN ('simulator','verified'));
INSERT INTO economy_config(action,effective_at,asset,base_units,multiplier,decay_step,decay_factor,max_age,daily_cap)
VALUES ('verified.meal.burger','-infinity','COIN',100,1.2,'6 hours',0.5,'1 day',300),
       ('verified.meal.cafe','-infinity','COIN',60,1,'6 hours',0.5,'1 day',300),
       ('verified.walk.steps','-infinity','COIN',30,1,'6 hours',0.5,'1 day',300);

CREATE FUNCTION attach_meal_effect() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path FROM CURRENT AS $$
DECLARE eid uuid;
BEGIN
    IF NEW.awarded>0 AND NEW.action IN ('meal.burger','meal.cafe') THEN
        INSERT INTO effects(character_id,source_asset,multiplier,remaining_uses)
            SELECT c.id,f.asset,f.multiplier,f.uses FROM characters c,food_rules f
            WHERE c.owner_id=NEW.owner_id AND f.asset='ITEM_MEAL_BURGER' RETURNING id INTO STRICT eid;
        INSERT INTO claim_effects VALUES(NEW.id,eid);
    END IF;
    RETURN NEW;
END $$;
CREATE TRIGGER add_claim_effect AFTER INSERT ON economy.claims FOR EACH ROW EXECUTE FUNCTION attach_meal_effect();

INSERT INTO storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
VALUES ('reward-evidence','reward-evidence',false,5242880,ARRAY['image/jpeg','image/png','image/webp']);
CREATE FUNCTION public.can_upload_reward_evidence(object_name text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path FROM CURRENT AS $$
    SELECT EXISTS (SELECT FROM uploads WHERE owner_id=auth.uid() AND expires_at>statement_timestamp()
        AND object_name=owner_id::text||'/'||id::text)
$$;
REVOKE ALL ON FUNCTION public.can_upload_reward_evidence(text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.can_upload_reward_evidence(text) TO authenticated;
CREATE POLICY upload_reserved_evidence ON storage.objects FOR INSERT TO authenticated
WITH CHECK(bucket_id='reward-evidence' AND public.can_upload_reward_evidence(name));

CREATE FUNCTION claim_data(owner uuid, cid uuid) RETURNS jsonb LANGUAGE sql STABLE SET search_path FROM CURRENT AS $$
    WITH ids AS (
        SELECT s.id,s.action,s.status,s.accepted_at FROM submissions s WHERE s.owner_id=owner AND s.id=cid
        UNION ALL SELECT c.id,c.action,'approved',c.accepted_at FROM economy.claims c
            WHERE c.owner_id=owner AND c.id=cid AND c.provider='simulator'
    )
    SELECT jsonb_strip_nulls(jsonb_build_object('id',i.id,'action',i.action,'status',i.status,'accepted_at',i.accepted_at,
        'awarded',CASE WHEN c.awarded>0 THEN jsonb_build_array(jsonb_build_object('asset',cfg.asset,'quantity',c.awarded))
                       WHEN c.id IS NOT NULL THEN '[]'::jsonb END,
        'zero_reason',CASE WHEN c.awarded=0 THEN 'daily_cap' END,'rules_version',c.config_id,
        'effect_ids',CASE WHEN e.effect_id IS NOT NULL THEN jsonb_build_array(e.effect_id) END))
    FROM ids i LEFT JOIN economy.claims c ON c.id=i.id LEFT JOIN economy_config cfg ON cfg.id=c.config_id
    LEFT JOIN claim_effects e ON e.claim_id=c.id
$$;

-- The same allocation trigger handles normal spending, escrow returns and exchanges.
-- Restrict the candidate source lots for an exchange or real-purchase recovery.
CREATE OR REPLACE FUNCTION economy.allocate_transfer(t ledger_transfers) RETURNS void
LANGUAGE plpgsql SET search_path = pg_catalog,economy,pg_temp AS $$
DECLARE
    journal_kind text;
    recovering boolean;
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
    SELECT j.kind, (original.claim_id IS NOT NULL OR t.origin='real_purchase')
        INTO journal_kind,recovering FROM journals j LEFT JOIN journals original ON original.id=j.reverses
        WHERE j.id=t.journal_id;
    FOR l IN SELECT * FROM wallet_lots WHERE account_id=t.from_account AND asset=t.asset AND remaining>0
             AND (sender<>'wallet' OR journal_kind<>'exchange' OR redeemable)
             AND (sender<>'wallet' OR NOT recovering OR NOT redeemable)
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

CREATE FUNCTION collect_recovery(s submissions, original uuid DEFAULT NULL) RETURNS void
LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
DECLARE wallet_id uuid; available bigint; debt bigint; amount bigint; j uuid; coin text;
BEGIN
    SELECT a.id INTO STRICT wallet_id FROM accounts a WHERE owner_id=s.owner_id AND purpose='wallet' FOR UPDATE;
    SELECT cfg.asset,r.outstanding INTO STRICT coin,debt FROM recoveries r JOIN economy.claims c ON c.id=r.claim_id
        JOIN economy_config cfg ON cfg.id=c.config_id WHERE r.claim_id=s.id FOR UPDATE OF r;
    SELECT coalesce(sum(remaining),0) INTO available FROM wallet_lots WHERE account_id=wallet_id AND asset=coin AND NOT redeemable;
    amount:=least(available,debt);
    IF amount=0 THEN RETURN; END IF;
    INSERT INTO journals(kind,reverses) VALUES(CASE WHEN original IS NULL THEN 'transfer' ELSE 'reversal' END,original)
        RETURNING id INTO j;
    INSERT INTO ledger_transfers(journal_id,asset,from_account,to_account,quantity,origin)
        SELECT j,coin,wallet_id,id,amount,'real_purchase' FROM accounts WHERE purpose='sink';
    UPDATE recoveries SET outstanding=outstanding-amount WHERE claim_id=s.id;
END $$;

CREATE FUNCTION verify_submission(s submissions, event_time timestamptz) RETURNS void
LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
DECLARE cfg economy_config; today date:=(statement_timestamp() AT TIME ZONE 'Asia/Seoul')::date;
    prior numeric; units bigint; j uuid; old submissions; age interval:=statement_timestamp()-event_time;
BEGIN
    IF s.status<>'pending_verification' THEN RETURN; END IF;
    PERFORM pg_advisory_xact_lock(hashtextextended(s.owner_id::text,0));
    cfg:=game_reward('verified.'||s.action);
    IF cfg.id IS NULL THEN RAISE EXCEPTION 'invalid_request'; END IF;
    IF age<interval '0' OR age>cfg.max_age THEN
        UPDATE submissions SET status='rejected' WHERE id=s.id;
        RETURN;
    END IF;
    SELECT coalesce(sum(c.awarded),0) INTO prior FROM economy.claims c JOIN economy_config p ON p.id=c.config_id
        WHERE c.owner_id=s.owner_id AND c.business_day=today AND c.action=s.action AND p.asset=cfg.asset;
    units:=reward_units(cfg,age,prior);
    INSERT INTO economy.claims(id,owner_id,request_id,evidence_key,provider,action,occurred_at,accepted_at,business_day,config_id,awarded)
        VALUES(s.id,s.owner_id,s.id,encode(sha256(convert_to(jsonb_build_array(s.partner,s.reference)::text,'UTF8')),'hex'),
            'verified',s.action,event_time,statement_timestamp(),today,cfg.id,units);
    IF units>0 THEN
        INSERT INTO journals(kind,claim_id) VALUES('reward',s.id) RETURNING id INTO j;
        INSERT INTO ledger_transfers(journal_id,asset,from_account,to_account,quantity,origin)
            SELECT j,cfg.asset,a.id,c.wallet,units,'real_purchase' FROM accounts a,characters c
            WHERE a.purpose='issuance' AND c.owner_id=s.owner_id;
        FOR old IN SELECT sub.* FROM submissions sub JOIN recoveries r ON r.claim_id=sub.id
            WHERE sub.owner_id=s.owner_id AND r.outstanding>0 ORDER BY sub.id LOOP
            PERFORM collect_recovery(old);
        END LOOP;
    END IF;
    UPDATE submissions SET status='approved' WHERE id=s.id;
END $$;

CREATE FUNCTION reconcile_purchase(merchant text, receipt text) RETURNS void
LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
DECLARE s submissions; original uuid; event_time timestamptz;
BEGIN
    SELECT * INTO s FROM submissions WHERE partner=merchant AND reference=receipt FOR UPDATE;
    IF NOT FOUND OR s.action='walk.steps' OR s.status='cancelled' THEN RETURN; END IF;
    IF EXISTS(SELECT FROM partner_events WHERE partner=merchant AND reference=receipt AND event_type='purchase.cancelled') THEN
        PERFORM pg_advisory_xact_lock(hashtextextended(s.owner_id::text,0));
        SELECT id INTO original FROM journals WHERE claim_id=s.id;
        IF original IS NOT NULL THEN
            INSERT INTO recoveries SELECT s.id,awarded FROM economy.claims WHERE id=s.id;
            PERFORM collect_recovery(s,original);
            UPDATE effects SET remaining_uses=0 WHERE id=(SELECT effect_id FROM claim_effects WHERE claim_id=s.id);
        END IF;
        UPDATE submissions SET status='cancelled' WHERE id=s.id;
    ELSE
        SELECT min(occurred_at) INTO event_time FROM partner_events
            WHERE partner=merchant AND reference=receipt AND event_type='purchase.completed';
        IF event_time IS NOT NULL THEN PERFORM verify_submission(s,event_time); END IF;
    END IF;
END $$;

-- Trusted review worker binds the verified merchant transaction / unique walking interval.
-- The partner's external reference is never chosen by the submitting player.
CREATE FUNCTION public.bind_reward_evidence(claim_id uuid,merchant text,receipt text,walk_verified_at timestamptz DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path FROM CURRENT AS $$
DECLARE s submissions;
BEGIN
    IF nullif(trim(merchant),'') IS NULL OR nullif(trim(receipt),'') IS NULL THEN RAISE EXCEPTION 'invalid_request'; END IF;
    PERFORM pg_advisory_xact_lock(hashtextextended(jsonb_build_array(merchant,receipt)::text,5));
    SELECT * INTO STRICT s FROM submissions WHERE id=claim_id FOR UPDATE;
    IF s.partner IS NOT NULL AND (s.partner,s.reference) IS DISTINCT FROM (merchant,receipt) THEN RAISE EXCEPTION 'request_payload_conflict'; END IF;
    UPDATE submissions SET partner=merchant,reference=receipt WHERE id=s.id RETURNING * INTO s;
    IF s.action='walk.steps' THEN
        IF walk_verified_at IS NULL OR NOT isfinite(walk_verified_at) THEN RAISE EXCEPTION 'invalid_request'; END IF;
        PERFORM verify_submission(s,walk_verified_at);
    ELSE PERFORM reconcile_purchase(merchant,receipt); END IF;
END $$;
INSERT INTO assets VALUES('COUPON_TEST_1000','coupon');
DO $$ DECLARE store uuid; offer uuid; j uuid;
BEGIN
    INSERT INTO accounts(purpose) VALUES('storage') RETURNING id INTO store;
    INSERT INTO offers(title,partner,rule,unit_cost_krw,budget_remaining,storage_account,coupon_asset)
        VALUES('테스트 1,000원 할인권','prototype','coupon.prototype',700,2100,store,'COUPON_TEST_1000') RETURNING id INTO offer;
    INSERT INTO coupon_units(offer_id) SELECT offer FROM generate_series(1,3);
    INSERT INTO journals(kind) VALUES('transfer') RETURNING id INTO j;
    PERFORM move_asset(j,'COUPON_TEST_1000',(SELECT id FROM accounts WHERE purpose='issuance'),store,3);
END $$;

CREATE FUNCTION redemption_data(r redemptions) RETURNS jsonb LANGUAGE sql IMMUTABLE AS $$
    SELECT jsonb_strip_nulls(jsonb_build_object('id',r.id,'offer_id',r.offer_id,'status',r.status,
        'code',CASE WHEN r.status IN ('issued','used') THEN 'TEST-'||r.unit_id::text END))
$$;
CREATE FUNCTION reserve_coupon(c characters,b jsonb) RETURNS jsonb LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
DECLARE o offers; cfg economy_config; unit uuid; hold uuid; j uuid; r redemptions;
BEGIN
    SELECT * INTO o FROM offers WHERE id=(b->>'offer_id')::uuid FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'invalid_offer'; END IF;
    cfg:=game_reward(o.rule);
    IF cfg.id IS NULL OR cfg.id IS DISTINCT FROM (b->>'price_version')::bigint THEN RAISE EXCEPTION 'price_changed'; END IF;
    IF cfg.coupon_cost_cap_krw IS NULL OR o.unit_cost_krw>cfg.coupon_cost_cap_krw OR
       o.budget_remaining<o.unit_cost_krw OR o.expires_at<=clock_timestamp() THEN RAISE EXCEPTION 'offer_unavailable'; END IF;
    SELECT u.id INTO unit FROM coupon_units u WHERE u.offer_id=o.id
        AND NOT EXISTS(SELECT FROM redemptions WHERE unit_id=u.id) ORDER BY u.id LIMIT 1 FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'offer_unavailable'; END IF;
    PERFORM id FROM accounts WHERE id=c.wallet FOR UPDATE;
    IF (SELECT coalesce(sum(remaining),0) FROM wallet_lots
        WHERE account_id=c.wallet AND asset=cfg.asset AND redeemable)<cfg.base_units THEN RAISE EXCEPTION 'insufficient_balance'; END IF;
    INSERT INTO accounts(purpose) VALUES('escrow') RETURNING id INTO hold;
    INSERT INTO journals(kind) VALUES('exchange') RETURNING id INTO j;
    PERFORM move_asset(j,cfg.asset,c.wallet,hold,cfg.base_units);
    PERFORM move_asset(j,o.coupon_asset,o.storage_account,hold,1);
    UPDATE offers SET budget_remaining=budget_remaining-o.unit_cost_krw WHERE id=o.id;
    INSERT INTO redemptions(owner_id,offer_id,unit_id,config_id,cost_krw,escrow,reservation)
        VALUES(c.owner_id,o.id,unit,cfg.id,o.unit_cost_krw,hold,j) RETURNING * INTO r;
    RETURN redemption_data(r);
END $$;
CREATE FUNCTION public.issue_reserved_test_coupons() RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path FROM CURRENT AS $$
DECLARE r redemptions; o offers; cfg economy_config; wallet_id uuid; j uuid; n integer:=0;
BEGIN
    FOR r IN SELECT * FROM redemptions WHERE status='reserved' ORDER BY created_at LIMIT 100 FOR UPDATE SKIP LOCKED LOOP
        SELECT * INTO STRICT o FROM offers WHERE id=r.offer_id;
        SELECT * INTO STRICT cfg FROM economy_config WHERE id=r.config_id;
        SELECT wallet INTO STRICT wallet_id FROM characters WHERE owner_id=r.owner_id;
        PERFORM id FROM accounts WHERE id IN (r.escrow,wallet_id) ORDER BY id FOR UPDATE;
        INSERT INTO journals(kind) VALUES('settlement') RETURNING id INTO j;
        PERFORM move_asset(j,cfg.asset,r.escrow,(SELECT id FROM accounts WHERE purpose='sink'),cfg.base_units);
        PERFORM move_asset(j,o.coupon_asset,r.escrow,wallet_id,1);
        UPDATE redemptions SET status='issued' WHERE id=r.id;
        n:=n+1;
    END LOOP;
    RETURN n;
END $$;

CREATE FUNCTION public.reward_command(op text,body jsonb,request_key uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path FROM CURRENT AS $$
DECLARE c characters; prior command_receipts; result jsonb; slot uploads; sub submissions; n integer; fault text;
BEGIN
    SELECT * INTO c FROM characters WHERE owner_id=auth.uid();
    IF NOT FOUND THEN RAISE EXCEPTION 'unauthorized'; END IF;
    IF request_key IS NULL OR jsonb_typeof(body) IS DISTINCT FROM 'object' OR op IS NULL OR op NOT IN ('createEvidenceUpload','createClaim','createRedemption') THEN RAISE EXCEPTION 'invalid_request'; END IF;
    -- Per-user lock also serializes the evidence intake rate limit.
    PERFORM pg_advisory_xact_lock(hashtextextended(c.id::text,51));
    SELECT * INTO prior FROM command_receipts WHERE actor=c.id AND command=op AND key=request_key;
    IF FOUND THEN
        IF prior.request IS DISTINCT FROM body THEN RAISE EXCEPTION 'request_payload_conflict'; END IF;
        RETURN jsonb_build_object('replay',true,'data',prior.result,'failure',prior.failure);
    END IF;
    BEGIN
    CASE op
    WHEN 'createEvidenceUpload' THEN
        SELECT count(*) INTO n FROM uploads WHERE owner_id=c.owner_id AND created_at>=statement_timestamp()-interval '1 minute';
        IF n>=5 THEN RAISE EXCEPTION 'rate_limited' USING HINT='60'; END IF;
        INSERT INTO uploads(owner_id,mime) VALUES(c.owner_id,body->>'content_type') RETURNING * INTO slot;
        result:=jsonb_build_object('evidence_ref',slot.id,'object_path',c.owner_id::text||'/'||slot.id::text,'expires_at',slot.expires_at);
    WHEN 'createClaim' THEN
        SELECT * INTO slot FROM uploads WHERE id=(body->>'evidence_ref')::uuid AND owner_id=c.owner_id FOR UPDATE;
        IF NOT FOUND THEN RAISE EXCEPTION 'invalid_evidence'; END IF;
        IF EXISTS(SELECT FROM submissions WHERE upload_id=slot.id) THEN RAISE EXCEPTION 'evidence_already_used'; END IF;
        IF slot.expires_at<=clock_timestamp() OR NOT EXISTS(SELECT FROM storage.objects WHERE bucket_id='reward-evidence'
            AND name=c.owner_id::text||'/'||slot.id::text AND metadata->>'mimetype'=slot.mime)
        THEN RAISE EXCEPTION 'invalid_evidence'; END IF;
        INSERT INTO submissions(owner_id,upload_id,action) VALUES(c.owner_id,slot.id,body->>'action') RETURNING * INTO sub;
        result:=claim_data(c.owner_id,sub.id);
    WHEN 'createRedemption' THEN result:=reserve_coupon(c,body);
    ELSE RAISE EXCEPTION 'invalid_request';
    END CASE;
    EXCEPTION WHEN raise_exception THEN
        IF SQLERRM NOT IN ('invalid_evidence','evidence_already_used','invalid_offer','price_changed',
                          'offer_unavailable','insufficient_balance') THEN RAISE; END IF;
        fault:=SQLERRM;
    END;
    INSERT INTO command_receipts(actor,command,key,request,result,failure)
        VALUES(c.id,op,request_key,body,coalesce(result,'null'::jsonb),fault);
    RETURN jsonb_build_object('replay',false,'data',result,'failure',fault);
END $$;

CREATE FUNCTION public.reward_read(op text,target uuid,params jsonb) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path FROM CURRENT AS $$
DECLARE c characters; result jsonb; lim integer:=coalesce((params->>'limit')::integer,30);
BEGIN
    SELECT * INTO c FROM characters WHERE owner_id=auth.uid();
    IF NOT FOUND THEN RAISE EXCEPTION 'unauthorized'; END IF;
    IF lim NOT BETWEEN 1 AND 100 THEN RAISE EXCEPTION 'invalid_request'; END IF;
    CASE op
    WHEN 'getClaim' THEN result:=claim_data(c.owner_id,target);
    WHEN 'listClaims' THEN
        WITH ids AS (SELECT id,accepted_at FROM submissions WHERE owner_id=c.owner_id
            UNION ALL SELECT id,accepted_at FROM economy.claims WHERE owner_id=c.owner_id AND provider='simulator'),
        page AS (SELECT * FROM ids WHERE params->>'cursor' IS NULL OR (accepted_at,id) <
                  (SELECT accepted_at,id FROM ids WHERE id=(params->>'cursor')::uuid)
                 ORDER BY accepted_at DESC,id DESC LIMIT lim+1),
        numbered AS (SELECT *,row_number() OVER(ORDER BY accepted_at DESC,id DESC) AS pos FROM page)
        SELECT jsonb_build_object('items',coalesce(jsonb_agg(claim_data(c.owner_id,id) ORDER BY pos) FILTER(WHERE pos<=lim),'[]'),
            'next_cursor',CASE WHEN count(*)>lim THEN max(id::text) FILTER(WHERE pos=lim) END) INTO result FROM numbered;
    WHEN 'listCouponOffers' THEN
        SELECT jsonb_build_object('items',coalesce(jsonb_agg(jsonb_build_object('id',o.id,'title',o.title,
            'face_value_krw',cfg.coupon_face_krw,'price',jsonb_build_object('asset',cfg.asset,'quantity',cfg.base_units),
            'price_version',cfg.id,'expires_at',o.expires_at,'available_now',CASE WHEN o.unit_cost_krw>cfg.coupon_cost_cap_krw
                OR o.expires_at<=statement_timestamp() THEN 0 ELSE least(o.budget_remaining/o.unit_cost_krw,
                (SELECT count(*) FROM coupon_units u WHERE u.offer_id=o.id AND NOT EXISTS(SELECT FROM redemptions WHERE unit_id=u.id)),
                floor((SELECT coalesce(sum(remaining),0) FROM wallet_lots WHERE account_id=c.wallet AND asset=cfg.asset AND redeemable)
                    / cfg.base_units)) END) ORDER BY o.id),'[]'))
        INTO result FROM offers o CROSS JOIN LATERAL game_reward(o.rule) cfg WHERE cfg.coupon_cost_cap_krw IS NOT NULL;
    WHEN 'getRedemption' THEN SELECT redemption_data(r) INTO result FROM redemptions r WHERE owner_id=c.owner_id AND id=target;
    ELSE RAISE EXCEPTION 'invalid_request';
    END CASE;
    IF result IS NULL THEN RAISE EXCEPTION 'not_found'; END IF;
    RETURN result;
END $$;

CREATE FUNCTION public.simulated_reward(actor uuid,request_key uuid,proof_key text,event_time timestamptz)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path FROM CURRENT AS $$
DECLARE cid uuid;
BEGIN
    SELECT claim_id INTO STRICT cid FROM economy.accept_simulated_meal(actor,request_key,proof_key,event_time);
    RETURN claim_data(actor,cid);
EXCEPTION WHEN unique_violation THEN RAISE EXCEPTION 'evidence_already_used';
END $$;
CREATE FUNCTION public.apply_reward_event(merchant text,body jsonb) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path FROM CURRENT AS $$
DECLARE ev partner_events; prior partner_events; r redemptions; j uuid;
BEGIN
    ev.partner:=merchant; ev.event_id:=body->>'event_id'; ev.event_type:=body->>'type';
    ev.reference:=body->>'reference'; ev.occurred_at:=world.input_timestamp(body->'occurred_at');
    IF nullif(merchant,'') IS NULL OR nullif(ev.event_id,'') IS NULL OR nullif(ev.reference,'') IS NULL OR
        ev.event_type NOT IN ('purchase.completed','purchase.cancelled','coupon.used') THEN RAISE EXCEPTION 'invalid_request'; END IF;
    PERFORM pg_advisory_xact_lock(hashtextextended(jsonb_build_array(merchant,ev.reference)::text,5));
    INSERT INTO partner_events VALUES(ev.*) ON CONFLICT DO NOTHING;
    IF NOT FOUND THEN
        SELECT * INTO STRICT prior FROM partner_events WHERE partner=merchant AND event_id=ev.event_id;
        IF prior IS DISTINCT FROM ev THEN RAISE EXCEPTION 'invalid_request'; END IF;
        RETURN;
    END IF;
    IF ev.event_type='coupon.used' THEN
        SELECT d.* INTO r FROM redemptions d JOIN offers o ON o.id=d.offer_id
            WHERE d.id=ev.reference::uuid AND o.partner=merchant FOR UPDATE OF d;
        IF NOT FOUND OR r.status NOT IN ('issued','used') THEN RAISE EXCEPTION 'invalid_request'; END IF;
        IF r.status='issued' THEN
            INSERT INTO journals(kind) VALUES('consumption') RETURNING id INTO j;
            PERFORM move_asset(j,(SELECT coupon_asset FROM offers WHERE id=r.offer_id),
                (SELECT wallet FROM characters WHERE owner_id=r.owner_id),(SELECT id FROM accounts WHERE purpose='sink'),1);
            UPDATE redemptions SET status='used' WHERE id=r.id;
        END IF;
    ELSE PERFORM reconcile_purchase(merchant,ev.reference); END IF;
END $$;

-- Keep the existing wallet reader and add coupon escrow to its projection.
ALTER FUNCTION world.balances(characters) RENAME TO balances_before_coupons;
CREATE FUNCTION world.balances(c characters) RETURNS TABLE(asset text,kind text,total numeric,redeemable numeric,escrowed numeric)
LANGUAGE sql STABLE SET search_path FROM CURRENT AS $$
    SELECT b.asset,b.kind,b.total,b.redeemable,b.escrowed+coalesce((
        SELECT sum(cfg.base_units) FROM redemptions r JOIN economy_config cfg ON cfg.id=r.config_id
        WHERE r.owner_id=c.owner_id AND r.status='reserved' AND cfg.asset=b.asset),0)
    FROM balances_before_coupons(c) b
$$;
REVOKE ALL ON FUNCTION world.balances(characters) FROM PUBLIC,anon,authenticated,service_role;

DO $$ DECLARE t record; BEGIN
    FOR t IN SELECT tablename FROM pg_tables WHERE schemaname='rewards' LOOP
        EXECUTE format('ALTER TABLE rewards.%I ENABLE ROW LEVEL SECURITY',t.tablename);
    END LOOP;
    IF EXISTS(SELECT FROM pg_extension WHERE extname='pg_cron') THEN
        PERFORM cron.schedule('issue-test-coupons','* * * * *','SELECT public.issue_reserved_test_coupons()');
    END IF;
END $$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA rewards FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON ALL TABLES IN SCHEMA rewards FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.bind_reward_evidence(uuid,text,text,timestamptz),public.issue_reserved_test_coupons(),
    public.simulated_reward(uuid,uuid,text,timestamptz),public.apply_reward_event(text,jsonb),
    public.reward_command(text,jsonb,uuid),public.reward_read(text,uuid,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.bind_reward_evidence(uuid,text,text,timestamptz),public.issue_reserved_test_coupons(),
    public.simulated_reward(uuid,uuid,text,timestamptz),public.apply_reward_event(text,jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.reward_command(text,jsonb,uuid),public.reward_read(text,uuid,jsonb) TO authenticated;
COMMIT;
