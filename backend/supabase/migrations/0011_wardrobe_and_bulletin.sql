BEGIN;
SET LOCAL search_path = pg_catalog,world,economy,pg_temp;

CREATE TABLE world.wardrobe_items (
    key text PRIMARY KEY, slot text NOT NULL CHECK(slot IN ('outfit','hat')), name text NOT NULL,
    tint_hex text, badge_emoji text NOT NULL, sort_order int NOT NULL UNIQUE
);
INSERT INTO wardrobe_items VALUES
    ('outfit.default','outfit','해든 기본 튜닉',NULL,'👕',1),
    ('outfit.forest_green','outfit','솔숲 탐험 망토','#c8f0d4','🧥',2),
    ('outfit.sunset_coral','outfit','노을빛 카디건','#ffd2be','🧶',3),
    ('outfit.ocean_blue','outfit','해변 마린 셔츠','#c7e6ff','⚓',4),
    ('hat.straw','hat','해든 밀짚모자',NULL,'👒',5),
    ('hat.crown','hat','축제 작은 왕관',NULL,'👑',6);
INSERT INTO economy_config(action,effective_at,asset,base_units,multiplier,decay_step,decay_factor,max_age,daily_cap)
    SELECT key,'-infinity','COIN',price,1,'1 day',1,'1 day',price FROM (VALUES
        ('outfit.forest_green',40),('outfit.sunset_coral',60),('outfit.ocean_blue',80),
        ('hat.straw',50),('hat.crown',120)
    ) prices(key,price);

CREATE TABLE world.wardrobe_owned (
    character_id uuid REFERENCES characters, item_key text REFERENCES wardrobe_items,
    purchase_journal uuid UNIQUE REFERENCES journals, PRIMARY KEY(character_id,item_key),
    CHECK ((item_key='outfit.default')=(purchase_journal IS NULL))
);
CREATE TABLE world.wardrobe_equipped (
    character_id uuid PRIMARY KEY REFERENCES characters, outfit_key text NOT NULL, hat_key text, title_id uuid,
    FOREIGN KEY(character_id,outfit_key) REFERENCES wardrobe_owned,
    FOREIGN KEY(character_id,hat_key) REFERENCES wardrobe_owned,
    FOREIGN KEY(character_id,title_id) REFERENCES codex_claims(character_id,milestone_id)
);
CREATE FUNCTION world.enroll_wardrobe() RETURNS trigger LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
BEGIN
    INSERT INTO wardrobe_owned(character_id,item_key) VALUES(NEW.id,'outfit.default');
    INSERT INTO wardrobe_equipped(character_id,outfit_key) VALUES(NEW.id,'outfit.default');
    RETURN NEW;
END $$;
CREATE TRIGGER enroll_wardrobe AFTER INSERT ON characters FOR EACH ROW EXECUTE FUNCTION enroll_wardrobe();
INSERT INTO wardrobe_owned(character_id,item_key) SELECT id,'outfit.default' FROM characters;
INSERT INTO wardrobe_equipped(character_id,outfit_key) SELECT id,'outfit.default' FROM characters;

CREATE FUNCTION world.wardrobe_state(c characters) RETURNS jsonb LANGUAGE sql STABLE SET search_path FROM CURRENT AS $$
    SELECT jsonb_build_object(
        'equipped',(SELECT jsonb_build_object('outfit_key',e.outfit_key,'hat_key',e.hat_key,'title_badge',m.title_badge)
            FROM wardrobe_equipped e LEFT JOIN codex_milestones m ON m.id=e.title_id WHERE e.character_id=c.id),
        'unlocked_keys',jsonb_agg(i.key ORDER BY i.sort_order) FILTER (WHERE o.item_key IS NOT NULL),
        'items',jsonb_agg(jsonb_build_object('key',i.key,'slot',i.slot,'name',i.name,'tint_hex',i.tint_hex,
            'badge_emoji',i.badge_emoji,'unlocked',o.item_key IS NOT NULL,
            'price_coins',CASE WHEN i.key='outfit.default' THEN 0 ELSE (game_reward(i.key)).base_units END) ORDER BY i.sort_order),
        'available_titles',(SELECT coalesce(jsonb_agg(m.title_badge ORDER BY m.id),'[]') FROM codex_claims cl
            JOIN codex_milestones m ON m.id=cl.milestone_id WHERE cl.character_id=c.id))
    FROM wardrobe_items i LEFT JOIN wardrobe_owned o ON o.item_key=i.key AND o.character_id=c.id
$$;

CREATE FUNCTION world.purchase_clothing(c characters,item text) RETURNS jsonb LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
DECLARE i wardrobe_items; cfg economy_config; j uuid;
BEGIN
    SELECT * INTO i FROM wardrobe_items WHERE key=item;
    IF NOT FOUND THEN RAISE EXCEPTION 'not_found'; END IF;
    IF EXISTS(SELECT FROM wardrobe_owned WHERE character_id=c.id AND item_key=i.key) THEN RAISE EXCEPTION 'already_owned'; END IF;
    cfg:=game_reward(i.key);
    IF cfg.asset IS DISTINCT FROM 'COIN' THEN RAISE EXCEPTION 'invalid wardrobe price configuration'; END IF;
    INSERT INTO journals(kind) VALUES('consumption') RETURNING id INTO j;
    PERFORM move_asset(j,'COIN',c.wallet,(SELECT id FROM accounts WHERE purpose='sink'),cfg.base_units);
    INSERT INTO wardrobe_owned VALUES(c.id,i.key,j);
    UPDATE wardrobe_equipped SET outfit_key=CASE WHEN i.slot='outfit' THEN i.key ELSE outfit_key END,
        hat_key=CASE WHEN i.slot='hat' THEN i.key ELSE hat_key END WHERE character_id=c.id;
    RETURN wardrobe_state(c);
END $$;

CREATE FUNCTION world.equip_clothing(c characters,b jsonb) RETURNS jsonb LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
DECLARE badge uuid;
BEGIN
    IF EXISTS(SELECT FROM (VALUES ('outfit',b->>'outfit_key'),('hat',b->>'hat_key')) requested(slot,key)
        WHERE requested.key IS NOT NULL AND NOT EXISTS(SELECT FROM wardrobe_items i JOIN wardrobe_owned o ON o.item_key=i.key
            WHERE o.character_id=c.id AND i.key=requested.key AND i.slot=requested.slot))
        THEN RAISE EXCEPTION 'item_not_owned'; END IF;
    IF b->>'title_badge' IS NOT NULL THEN
        SELECT cl.milestone_id INTO badge FROM codex_claims cl JOIN codex_milestones m ON m.id=cl.milestone_id
            WHERE cl.character_id=c.id AND m.title_badge=b->>'title_badge';
        IF NOT FOUND THEN RAISE EXCEPTION 'title_not_unlocked'; END IF;
    END IF;
    UPDATE wardrobe_equipped SET outfit_key=coalesce(b->>'outfit_key',outfit_key),
        hat_key=CASE WHEN b ? 'hat_key' THEN b->>'hat_key' ELSE hat_key END,
        title_id=CASE WHEN b ? 'title_badge' THEN badge ELSE title_id END WHERE character_id=c.id;
    RETURN wardrobe_state(c);
END $$;

CREATE TABLE world.bulletin_posts (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(), town_id uuid NOT NULL REFERENCES towns,
    author_character_id uuid NOT NULL REFERENCES characters, message text NOT NULL CHECK(char_length(message) BETWEEN 1 AND 160),
    created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX bulletin_latest ON bulletin_posts(town_id,created_at DESC,id DESC);
CREATE FUNCTION world.bulletin_post_json(p bulletin_posts) RETURNS jsonb LANGUAGE sql STABLE SET search_path FROM CURRENT AS $$
    SELECT jsonb_build_object('id',p.id,'author_character_id',p.author_character_id,'author_name',resident_name(p.author_character_id),
        'message',p.message,'created_at',p.created_at)
$$;
CREATE TABLE world.season_festival (
    town_id uuid PRIMARY KEY REFERENCES towns, season_title text NOT NULL, season_subtitle text NOT NULL,
    week_start date NOT NULL CHECK(extract(isodow FROM week_start)=1), festival_goal int NOT NULL CHECK(festival_goal>0),
    festival_progress int NOT NULL CHECK(festival_progress BETWEEN 0 AND festival_goal)
);
CREATE TABLE world.festival_cheers (
    character_id uuid REFERENCES characters, cheered_day date, town_id uuid NOT NULL REFERENCES season_festival,
    PRIMARY KEY(character_id,cheered_day)
);
CREATE FUNCTION world.festival_week(day date) RETURNS date LANGUAGE sql IMMUTABLE STRICT SET search_path FROM CURRENT AS $$
    SELECT day-(extract(isodow FROM day)::int-1)
$$;
INSERT INTO season_festival VALUES('00000000-0000-4000-8000-000000000001','봄빛 해든 주말 마켓 축제',
    '마을 주민 모두가 함께 채우는 주간 공동 응원 게이지',festival_week(npc_day(statement_timestamp())),50,18);

CREATE FUNCTION world.bulletin_page(c characters) RETURNS jsonb LANGUAGE sql STABLE SET search_path FROM CURRENT AS $$
    SELECT jsonb_build_object('season_title',f.season_title,'season_subtitle',f.season_subtitle,'festival_goal',f.festival_goal,
        'festival_progress',CASE WHEN f.week_start=festival_week(today) THEN f.festival_progress ELSE 0 END,
        'cheered_today',EXISTS(SELECT FROM festival_cheers WHERE character_id=c.id AND cheered_day=today),
        'posts',(SELECT coalesce(jsonb_agg(bulletin_post_json(page.post) ORDER BY (page.post).created_at DESC,(page.post).id DESC),'[]')
            FROM (SELECT p AS post FROM bulletin_posts p WHERE town_id=c.town_id ORDER BY created_at DESC,id DESC LIMIT 20) page))
    FROM season_festival f CROSS JOIN (SELECT npc_day(statement_timestamp()) AS today) d WHERE f.town_id=c.town_id
$$;
CREATE FUNCTION world.cheer_festival(c characters) RETURNS jsonb LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
DECLARE f season_festival; today date; week date;
BEGIN
    SELECT * INTO f FROM season_festival WHERE town_id=c.town_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'not_found'; END IF;
    today:=npc_day(clock_timestamp()); week:=festival_week(today);
    INSERT INTO festival_cheers VALUES(c.id,today,c.town_id) ON CONFLICT DO NOTHING;
    IF NOT FOUND THEN RAISE EXCEPTION 'already_cheered_today'; END IF;
    UPDATE season_festival SET week_start=week,
        festival_progress=CASE WHEN week_start=week THEN least(festival_progress::bigint+1,festival_goal) ELSE 1 END
        WHERE town_id=c.town_id RETURNING * INTO f;
    INSERT INTO character_skills VALUES(c.id,'community',5)
        ON CONFLICT(character_id,skill) DO UPDATE SET xp=character_skills.xp+excluded.xp;
    RETURN jsonb_build_object('festival_goal',f.festival_goal,'festival_progress',f.festival_progress,'cheered_today',true,'reward_xp',5);
END $$;

CREATE FUNCTION public.village_read(op text,target uuid,params jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path FROM CURRENT AS $$
DECLARE c characters; result jsonb;
BEGIN
    SELECT * INTO c FROM characters WHERE owner_id=auth.uid();
    IF NOT FOUND THEN RAISE EXCEPTION 'unauthorized'; END IF;
    IF target IS NOT NULL OR params IS DISTINCT FROM '{}'::jsonb THEN RAISE EXCEPTION 'invalid_request'; END IF;
    CASE op
        WHEN 'getWardrobe' THEN RETURN wardrobe_state(c);
        WHEN 'getBulletin' THEN
            result:=bulletin_page(c);
            IF result IS NULL THEN RAISE EXCEPTION 'not_found'; END IF;
            RETURN result;
        ELSE RAISE EXCEPTION 'invalid_request';
    END CASE;
END $$;

CREATE FUNCTION public.village_command(op text,target uuid,body jsonb,request_key uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path FROM CURRENT AS $$
DECLARE c characters; receipt command_receipts; result jsonb; fault text; msg text; post bulletin_posts;
BEGIN
    SELECT * INTO c FROM characters WHERE owner_id=auth.uid();
    IF NOT FOUND THEN RAISE EXCEPTION 'unauthorized'; END IF;
    IF op IS NULL OR op NOT IN ('purchaseWardrobeItem','equipWardrobe','postBulletin','cheerFestival')
        OR target IS NOT NULL OR request_key IS NULL OR jsonb_typeof(body) IS DISTINCT FROM 'object'
        THEN RAISE EXCEPTION 'invalid_request'; END IF;
    PERFORM id FROM accounts WHERE id=c.wallet FOR UPDATE;
    SELECT * INTO receipt FROM command_receipts WHERE actor=c.id AND command=op AND key=request_key;
    IF FOUND THEN
        IF receipt.request<>body THEN RAISE EXCEPTION 'request_payload_conflict'; END IF;
        RETURN jsonb_build_object('replay',true,'data',receipt.result,'failure',receipt.failure);
    END IF;
    BEGIN
        CASE op
            WHEN 'purchaseWardrobeItem' THEN
                IF body-'item_key'<>'{}' OR jsonb_typeof(body->'item_key') IS DISTINCT FROM 'string'
                    THEN RAISE EXCEPTION 'invalid_request'; END IF;
                result:=purchase_clothing(c,body->>'item_key');
            WHEN 'equipWardrobe' THEN
                IF body-ARRAY['outfit_key','hat_key','title_badge']<>'{}' OR jsonb_typeof(body->'outfit_key')<>'string'
                    OR jsonb_typeof(body->'hat_key') NOT IN ('string','null') OR jsonb_typeof(body->'title_badge') NOT IN ('string','null')
                    THEN RAISE EXCEPTION 'invalid_request'; END IF;
                result:=equip_clothing(c,body);
            WHEN 'postBulletin' THEN
                IF body-'message'<>'{}' THEN RAISE EXCEPTION 'invalid_request'; END IF;
                -- Use the client's String.trim() whitespace set regardless of database collation.
                msg:=btrim(body->>'message',U&'\0009\000A\000B\000C\000D\0020\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF');
                IF jsonb_typeof(body->'message') IS DISTINCT FROM 'string' OR char_length(msg) NOT BETWEEN 1 AND 160
                    THEN RAISE EXCEPTION 'invalid_bulletin_message'; END IF;
                INSERT INTO bulletin_posts(town_id,author_character_id,message) VALUES(c.town_id,c.id,msg) RETURNING * INTO post;
                result:=bulletin_post_json(post);
            WHEN 'cheerFestival' THEN
                IF body<>'{}' THEN RAISE EXCEPTION 'invalid_request'; END IF;
                result:=cheer_festival(c);
            ELSE RAISE EXCEPTION 'invalid_request';
        END CASE;
    EXCEPTION WHEN raise_exception THEN
        IF SQLERRM NOT IN ('already_owned','insufficient_balance','not_found','item_not_owned','title_not_unlocked',
            'invalid_bulletin_message','already_cheered_today') THEN RAISE; END IF;
        fault:=SQLERRM;
    END;
    INSERT INTO command_receipts VALUES(c.id,op,request_key,body,coalesce(result,'null'::jsonb),fault);
    RETURN jsonb_build_object('replay',false,'data',result,'failure',fault);
END $$;
ALTER TABLE wardrobe_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE wardrobe_owned ENABLE ROW LEVEL SECURITY;
ALTER TABLE wardrobe_equipped ENABLE ROW LEVEL SECURITY;
ALTER TABLE bulletin_posts ENABLE ROW LEVEL SECURITY;
ALTER TABLE season_festival ENABLE ROW LEVEL SECURITY;
ALTER TABLE festival_cheers ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON wardrobe_items,wardrobe_owned,wardrobe_equipped,bulletin_posts,season_festival,festival_cheers
    FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION enroll_wardrobe(),wardrobe_state(characters),purchase_clothing(characters,text),equip_clothing(characters,jsonb),
    bulletin_post_json(bulletin_posts),festival_week(date),bulletin_page(characters),cheer_festival(characters),
    public.village_read(text,uuid,jsonb),public.village_command(text,uuid,jsonb,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.village_read(text,uuid,jsonb),public.village_command(text,uuid,jsonb,uuid) TO authenticated;
COMMIT;
