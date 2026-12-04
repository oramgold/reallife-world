BEGIN;
SET LOCAL search_path = pg_catalog,world,economy,pg_temp;

CREATE TABLE world.o2o_missions (
    id uuid PRIMARY KEY,
    key text NOT NULL UNIQUE,
    title text NOT NULL,
    category text NOT NULL CHECK (category IN ('walk','cafe','dining','culture')),
    real_life_task text NOT NULL,
    location_hint text NOT NULL,
    real_life_reward_label text NOT NULL,
    skill text NOT NULL,
    xp int NOT NULL CHECK (xp > 0),
    item text REFERENCES assets(code) CHECK (item LIKE 'ITEM\_%' ESCAPE '\'),
    stamps int NOT NULL CHECK (stamps > 0)
);
INSERT INTO o2o_missions VALUES
    ('94000000-0000-4000-8000-000000000001','o2o.walk_3000','동네 산책 3,000보 걷기','walk',
     '밖에서 가볍게 20분 산책하고 오늘의 걸음을 인증해 주세요.','어디서나 산책로 · 공원','현실 건강 스탬프 +1','foraging',15,'ITEM_WOOD',1),
    ('94000000-0000-4000-8000-000000000002','o2o.eco_tumbler','동네 카페 텀블러 사용하기','cafe',
     '카페에서 일회용 컵 대신 개인 텀블러를 사용하고 체크인하세요.','동네 카페 · 로컬 로스터리','에코 스탬프 +1','community',15,'ITEM_BREAD',1),
    ('94000000-0000-4000-8000-000000000003','o2o.local_dining','로컬 식당에서 따뜻한 한 끼','dining',
     '동네 식당/버거 가게에서 식사하고 캐릭터에게도 버거를 선물하세요.','버거 골목 제휴 매장 · 동네 식당','미식 스탬프 +1','cooking',15,'ITEM_MEAL_BURGER',1),
    ('94000000-0000-4000-8000-000000000004','o2o.bookstore_visit','서점·도서관 20분 머물기','culture',
     '조용한 서점이나 도서관에서 책 한 권을 펼치고 체크인하세요.','동네 책방 · 도서관','문화 스탬프 +1','codex',20,NULL,1);

INSERT INTO economy_config(action,effective_at,asset,base_units,multiplier,decay_step,decay_factor,max_age,daily_cap)
SELECT key,'-infinity','COIN',coins,1,'1 day',1,'1 day',coins
FROM (VALUES ('o2o.walk_3000',30),('o2o.eco_tumbler',25),('o2o.local_dining',35),('o2o.bookstore_visit',25)) AS rewards(key,coins);

CREATE TABLE world.o2o_checkins (
    character_id uuid REFERENCES characters,
    day date NOT NULL,
    mission_id uuid REFERENCES o2o_missions,
    proof_note text CHECK (char_length(proof_note) <= 140),
    journal_id uuid NOT NULL UNIQUE REFERENCES journals,
    config_id bigint NOT NULL REFERENCES economy_config,
    total_stamps bigint NOT NULL CHECK (total_stamps > 0),
    PRIMARY KEY (character_id,day,mission_id),
    UNIQUE (character_id,total_stamps)
);

CREATE FUNCTION world.o2o_summary(m o2o_missions, coins int, completed boolean)
RETURNS jsonb LANGUAGE sql STABLE SET search_path FROM CURRENT AS $$
    SELECT jsonb_build_object('id',m.id,'key',m.key,'title',m.title,'category',m.category,
        'real_life_task',m.real_life_task,'location_hint',m.location_hint,'real_life_reward_label',m.real_life_reward_label,
        'completed_today',completed,'game_reward',jsonb_build_object('coins',coins,'redeemable',false,
        'skill',m.skill,'xp',m.xp,'item',m.item,'stamps',m.stamps))
$$;

CREATE FUNCTION public.o2o_read(op text,target uuid,params jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path FROM CURRENT AS $$
DECLARE actor_id uuid; today date := (statement_timestamp() AT TIME ZONE 'Asia/Seoul')::date;
BEGIN
    SELECT id INTO actor_id FROM characters WHERE owner_id=auth.uid();
    IF NOT FOUND THEN RAISE EXCEPTION 'unauthorized'; END IF;
    IF op IS DISTINCT FROM 'listO2oMissions' OR target IS NOT NULL OR params IS DISTINCT FROM '{}'::jsonb
        THEN RAISE EXCEPTION 'invalid_request'; END IF;
    RETURN (SELECT jsonb_build_object('day',today,'total_stamps',
        (SELECT coalesce(max(total_stamps),0) FROM o2o_checkins WHERE character_id=actor_id),
        'items',coalesce(jsonb_agg(o2o_summary(m,(game_reward(m.key)).base_units,h.mission_id IS NOT NULL) ORDER BY m.id),'[]'))
        FROM o2o_missions m LEFT JOIN o2o_checkins h ON h.mission_id=m.id AND h.day=today AND h.character_id=actor_id);
END $$;

CREATE FUNCTION public.o2o_command(op text,target uuid,body jsonb,request_key uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path FROM CURRENT AS $$
DECLARE
    c characters; m o2o_missions; cfg economy_config; receipt command_receipts;
    payload jsonb := jsonb_build_array(target,body); result jsonb; fault text;
    today date; journal uuid; issuer uuid; stamps_after bigint;
BEGIN
    SELECT * INTO c FROM characters WHERE owner_id=auth.uid();
    IF NOT FOUND THEN RAISE EXCEPTION 'unauthorized'; END IF;
    IF op IS DISTINCT FROM 'checkinO2oMission' OR target IS NULL OR request_key IS NULL
        OR jsonb_typeof(body) IS DISTINCT FROM 'object' OR body-'proof_note' <> '{}'::jsonb
        THEN RAISE EXCEPTION 'invalid_request'; END IF;

    -- Serialize both daily admission and the cumulative stamp count across all missions.
    PERFORM id FROM accounts WHERE id=c.wallet FOR UPDATE;
    SELECT * INTO receipt FROM command_receipts WHERE actor=c.id AND command=op AND key=request_key;
    IF FOUND THEN
        IF receipt.request <> payload THEN RAISE EXCEPTION 'request_payload_conflict'; END IF;
        RETURN jsonb_build_object('replay',true,'data',receipt.result,'failure',receipt.failure);
    END IF;

    today := (clock_timestamp() AT TIME ZONE 'Asia/Seoul')::date;
    SELECT * INTO m FROM o2o_missions WHERE id=target;
    IF body ? 'proof_note' AND (jsonb_typeof(body->'proof_note') <> 'string' OR char_length(body->>'proof_note') > 140)
        THEN fault := 'invalid_proof_note';
    ELSIF m.id IS NULL THEN fault := 'not_found';
    ELSIF EXISTS (SELECT FROM o2o_checkins WHERE character_id=c.id AND day=today AND mission_id=target)
        THEN fault := 'already_checked_in_today';
    ELSE
        cfg := game_reward(m.key);
        IF cfg.asset IS DISTINCT FROM 'COIN' THEN RAISE EXCEPTION 'invalid O2O reward configuration'; END IF;
        SELECT id INTO STRICT issuer FROM accounts WHERE purpose='issuance';
        INSERT INTO journals(kind) VALUES ('transfer') RETURNING id INTO journal;
        -- Ordinary issuance credits a non-redeemable lot; item credits feed the existing codex.
        PERFORM move_asset(journal,'COIN',issuer,c.wallet,cfg.base_units);
        IF m.item IS NOT NULL THEN PERFORM move_asset(journal,m.item,issuer,c.wallet,1); END IF;
        INSERT INTO character_skills(character_id,skill,xp) VALUES (c.id,m.skill,m.xp)
            ON CONFLICT(character_id,skill) DO UPDATE SET xp=character_skills.xp+excluded.xp;
        INSERT INTO o2o_checkins(character_id,day,mission_id,proof_note,journal_id,config_id,total_stamps)
            SELECT c.id,today,m.id,body->>'proof_note',journal,cfg.id,coalesce(max(total_stamps),0)+m.stamps
            FROM o2o_checkins WHERE character_id=c.id RETURNING total_stamps INTO stamps_after;
        result := jsonb_build_object('mission',o2o_summary(m,cfg.base_units,true),'total_stamps',stamps_after,
            'message',format('%s 완료! %s COIN · 스탬프 +%s',m.title,cfg.base_units,m.stamps));
    END IF;
    INSERT INTO command_receipts VALUES (c.id,op,request_key,payload,coalesce(result,'null'::jsonb),fault);
    RETURN jsonb_build_object('replay',false,'data',result,'failure',fault);
END $$;

ALTER TABLE o2o_missions ENABLE ROW LEVEL SECURITY;
ALTER TABLE o2o_checkins ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON o2o_missions,o2o_checkins FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION o2o_summary(o2o_missions,int,boolean),public.o2o_read(text,uuid,jsonb),
    public.o2o_command(text,uuid,jsonb,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.o2o_read(text,uuid,jsonb),public.o2o_command(text,uuid,jsonb,uuid) TO authenticated;
COMMIT;
