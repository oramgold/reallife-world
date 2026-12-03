BEGIN;
SET LOCAL search_path = pg_catalog,world,economy,pg_temp;

CREATE TYPE world.codex_category AS ENUM ('forage_fish','crops_cooking','furniture');
CREATE TABLE world.codex_catalog (
    asset text PRIMARY KEY REFERENCES assets(code),
    category codex_category NOT NULL,
    title text NOT NULL,
    sort_order smallint NOT NULL UNIQUE
);
INSERT INTO codex_catalog VALUES
    ('ITEM_WOOD','forage_fish','원목 목재',1),
    ('ITEM_HARDWOOD','forage_fish','단단한 원목',2),
    ('ITEM_MUSHROOM','forage_fish','솔숲 버섯',3),
    ('ITEM_FISH','forage_fish','강변 생선',4),
    ('ITEM_SHELL','forage_fish','바다 조개',5),
    ('ITEM_CARROT','crops_cooking','당근',6),
    ('ITEM_BREAD','crops_cooking','갓 구운 빵',7),
    ('ITEM_FISH_STEW','crops_cooking','생선 스튜',8),
    ('ITEM_MUSHROOM_SOUP','crops_cooking','버섯 수프',9),
    ('ITEM_MEAL_BURGER','crops_cooking','수제버거 식사',10),
    ('ITEM_TABLE','furniture','원목 식탁',11),
    ('ITEM_CHAIR','furniture','원목 의자',12),
    ('ITEM_SHELL_CHAIR','furniture','조개 의자',13),
    ('ITEM_BED','furniture','아늑한 침대',14),
    ('ITEM_SOFA','furniture','패브릭 소파',15);

CREATE TABLE world.codex_milestones (
    id uuid PRIMARY KEY, key text NOT NULL UNIQUE, title text NOT NULL, category codex_category,
    target int NOT NULL CHECK (target>0), reward_xp int NOT NULL CHECK (reward_xp>0), title_badge text NOT NULL UNIQUE
);
INSERT INTO codex_milestones VALUES
    ('91000000-0000-4000-8000-000000000001','codex.first3','해든 마을 입문 수집가',NULL,3,15,'입문 수집가'),
    ('91000000-0000-4000-8000-000000000002','codex.forage3','숲과 바다의 탐험가','forage_fish',3,20,'자연 탐험가'),
    ('91000000-0000-4000-8000-000000000003','codex.cooking3','해든 마을 미식가','crops_cooking',3,20,'해든 미식가'),
    ('91000000-0000-4000-8000-000000000004','codex.furniture3','아늑한 인테리어 장인','furniture',3,25,'인테리어 장인');
INSERT INTO economy_config(action,effective_at,asset,base_units,multiplier,decay_step,decay_factor,max_age,daily_cap)
    SELECT key,'-infinity','COIN',coins,1,'1 day',1,'1 day',coins FROM (VALUES
        ('codex.first3',15),('codex.forage3',20),('codex.cooking3',20),('codex.furniture3',25)
    ) AS rewards(key,coins);

CREATE TABLE world.codex_claims (
    character_id uuid REFERENCES characters, milestone_id uuid REFERENCES codex_milestones,
    journal_id uuid NOT NULL UNIQUE REFERENCES journals, config_id bigint NOT NULL REFERENCES economy_config,
    PRIMARY KEY(character_id,milestone_id)
);

-- Placements have no historical timestamp. Record first observation for homes
-- with furniture that has no wallet history (e.g. imported layouts).
CREATE TABLE world.codex_home_finds (
    character_id uuid REFERENCES characters, asset text REFERENCES codex_catalog,
    first_seen timestamptz NOT NULL DEFAULT statement_timestamp(), PRIMARY KEY(character_id,asset)
);
CREATE FUNCTION world.observe_codex_placement() RETURNS trigger
LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
BEGIN
    INSERT INTO codex_home_finds(character_id,asset)
        SELECT s.home_character_id,k.asset FROM spaces s JOIN codex_catalog k ON k.asset=NEW.asset
        WHERE s.id=NEW.space_id AND s.home_character_id IS NOT NULL ON CONFLICT DO NOTHING;
    RETURN NEW;
END $$;
CREATE TRIGGER observe_codex_placement AFTER INSERT OR UPDATE OF space_id,asset ON placements
    FOR EACH ROW EXECUTE FUNCTION observe_codex_placement();
INSERT INTO codex_home_finds(character_id,asset)
    SELECT DISTINCT s.home_character_id,k.asset FROM placements p JOIN spaces s ON s.id=p.space_id
    JOIN codex_catalog k ON k.asset=p.asset WHERE s.home_character_id IS NOT NULL;

CREATE FUNCTION world.codex_entries(c characters)
RETURNS TABLE(asset text,category codex_category,title text,sort_order smallint,quantity numeric,first_at timestamptz)
LANGUAGE sql STABLE SET search_path FROM CURRENT AS $$
    WITH credits AS (
        SELECT t.asset,sum(t.quantity) received,min(j.created_at) first_at
        FROM ledger_transfers t JOIN journals j ON j.id=t.journal_id JOIN codex_catalog k USING(asset)
        WHERE t.to_account=c.wallet GROUP BY t.asset
    ), debits AS (
        SELECT t.asset,sum(t.quantity) spent FROM ledger_transfers t JOIN codex_catalog k USING(asset)
        WHERE t.from_account=c.wallet GROUP BY t.asset
    ), placed AS (
        SELECT p.asset,count(*) n FROM placements p JOIN spaces s ON s.id=p.space_id
        WHERE s.home_character_id=c.id GROUP BY p.asset
    )
    SELECT k.asset,k.category,k.title,k.sort_order,
        greatest(coalesce(i.received,0), coalesce(i.received,0)-coalesce(d.spent,0)+coalesce(p.n,0),
                 CASE WHEN h.first_seen IS NOT NULL THEN 1 ELSE 0 END),
        least(i.first_at,h.first_seen)
    FROM codex_catalog k LEFT JOIN credits i USING(asset) LEFT JOIN debits d USING(asset)
    LEFT JOIN placed p USING(asset) LEFT JOIN codex_home_finds h ON h.asset=k.asset AND h.character_id=c.id
$$;

CREATE FUNCTION world.codex_milestone_json(m codex_milestones,coins int,progress int,claimed boolean)
RETURNS jsonb LANGUAGE sql STABLE SET search_path FROM CURRENT AS $$
    SELECT jsonb_build_object('id',m.id,'key',m.key,'title',m.title,'category',m.category,'target',m.target,
        'progress',least(m.target,progress),'status',CASE WHEN claimed THEN 'claimed'
            WHEN progress>=m.target THEN 'ready' ELSE 'active' END,
        'reward',jsonb_build_object('coins',coins,'xp',m.reward_xp,'title_badge',m.title_badge))
$$;

CREATE FUNCTION public.codex_read(op text,target uuid,params jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path FROM CURRENT AS $$
DECLARE c characters; page jsonb;
BEGIN
    SELECT * INTO c FROM characters WHERE owner_id=auth.uid();
    IF NOT FOUND THEN RAISE EXCEPTION 'unauthorized'; END IF;
    IF op IS DISTINCT FROM 'getCodex' OR target IS NOT NULL OR params IS DISTINCT FROM '{}'::jsonb
        THEN RAISE EXCEPTION 'invalid_request'; END IF;
    WITH entries AS MATERIALIZED (SELECT * FROM codex_entries(c)), milestones AS (
        SELECT m.id,m.title_badge,cl.journal_id IS NOT NULL claimed,
            codex_milestone_json(m,coalesce(paid.base_units,(game_reward(m.key)).base_units),
                (SELECT count(*)::int FROM entries e WHERE e.quantity>0 AND (m.category IS NULL OR e.category=m.category)),
                cl.journal_id IS NOT NULL) entry
        FROM codex_milestones m LEFT JOIN codex_claims cl ON cl.milestone_id=m.id AND cl.character_id=c.id
        LEFT JOIN economy_config paid ON paid.id=cl.config_id
    )
    SELECT jsonb_build_object('discovered_count',count(*) FILTER (WHERE quantity>0),'total_count',count(*),
        'entries',jsonb_agg(jsonb_build_object('asset',asset,'category',category,'title',title,
            'discovered',quantity>0,'count',quantity,'first_discovered_at',first_at) ORDER BY sort_order),
        'milestones',(SELECT jsonb_agg(entry ORDER BY id) FROM milestones),
        'titles',(SELECT coalesce(jsonb_agg(title_badge ORDER BY id) FILTER (WHERE claimed),'[]') FROM milestones))
    INTO page FROM entries;
    RETURN page;
END $$;

CREATE FUNCTION public.codex_command(op text,target uuid,body jsonb,request_key uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path FROM CURRENT AS $$
DECLARE c characters; m codex_milestones; cfg economy_config; progress int; j uuid;
    receipt command_receipts; payload jsonb:=jsonb_build_array(target,body); result jsonb; fault text;
BEGIN
    SELECT * INTO c FROM characters WHERE owner_id=auth.uid();
    IF NOT FOUND THEN RAISE EXCEPTION 'unauthorized'; END IF;
    IF op IS DISTINCT FROM 'claimCodexMilestone' OR target IS NULL OR request_key IS NULL
        OR body IS DISTINCT FROM '{}'::jsonb THEN RAISE EXCEPTION 'invalid_request'; END IF;
    PERFORM id FROM accounts WHERE id=c.wallet FOR UPDATE;
    SELECT * INTO receipt FROM command_receipts WHERE actor=c.id AND command=op AND key=request_key;
    IF FOUND THEN
        IF receipt.request<>payload THEN RAISE EXCEPTION 'request_payload_conflict'; END IF;
        RETURN jsonb_build_object('replay',true,'data',receipt.result,'failure',receipt.failure);
    END IF;

    SELECT * INTO m FROM codex_milestones WHERE id=codex_command.target;
    IF NOT FOUND THEN fault:='not_found';
    ELSIF EXISTS(SELECT FROM codex_claims WHERE character_id=c.id AND milestone_id=m.id) THEN
        fault:='milestone_already_claimed';
    ELSE
        SELECT count(*) INTO progress FROM codex_entries(c) e
            WHERE e.quantity>0 AND (m.category IS NULL OR m.category=e.category);
        IF progress<m.target THEN fault:='milestone_not_ready';
        ELSE
            cfg:=game_reward(m.key);
            IF cfg.asset IS DISTINCT FROM 'COIN' THEN RAISE EXCEPTION 'invalid codex reward configuration'; END IF;
            INSERT INTO journals(kind) VALUES ('transfer') RETURNING id INTO j;
            -- Ordinary issuance goes through the existing non-redeemable lot allocator.
            PERFORM move_asset(j,'COIN',(SELECT id FROM accounts WHERE purpose='issuance'),c.wallet,cfg.base_units);
            INSERT INTO character_skills VALUES(c.id,'codex',m.reward_xp)
                ON CONFLICT(character_id,skill) DO UPDATE SET xp=character_skills.xp+excluded.xp;
            INSERT INTO codex_claims VALUES(c.id,m.id,j,cfg.id);
            result:=codex_milestone_json(m,cfg.base_units,progress,true);
        END IF;
    END IF;
    INSERT INTO command_receipts VALUES(c.id,op,request_key,payload,coalesce(result,'null'::jsonb),fault);
    RETURN jsonb_build_object('replay',false,'data',result,'failure',fault);
END $$;

ALTER TABLE codex_catalog ENABLE ROW LEVEL SECURITY;
ALTER TABLE codex_milestones ENABLE ROW LEVEL SECURITY;
ALTER TABLE codex_home_finds ENABLE ROW LEVEL SECURITY;
ALTER TABLE codex_claims ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON codex_catalog,codex_milestones,codex_home_finds,codex_claims FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION observe_codex_placement(),codex_entries(characters),codex_milestone_json(codex_milestones,int,int,boolean),
    public.codex_read(text,uuid,jsonb),public.codex_command(text,uuid,jsonb,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.codex_read(text,uuid,jsonb),public.codex_command(text,uuid,jsonb,uuid) TO authenticated;
COMMIT;
