BEGIN;
SET LOCAL search_path = world,economy,pg_catalog,pg_temp;

INSERT INTO assets(code,kind) SELECT a,'item' FROM unnest(ARRAY[
    'ITEM_HARDWOOD','ITEM_MUSHROOM','ITEM_SHELL','ITEM_TRAIL_SIGN','ITEM_SHELL_CART','ITEM_STAGE',
    'ITEM_SHELL_CHAIR','ITEM_MUSHROOM_SOUP']) a;
INSERT INTO facilities(asset,kind) VALUES ('ITEM_TRAIL_SIGN','trail'),('ITEM_SHELL_CART','beach_stand'),
    ('ITEM_STAGE','stage'),('ITEM_SHELL_CHAIR','decor');
INSERT INTO food_rules VALUES ('ITEM_MUSHROOM_SOUP',2,2);

DO $$
DECLARE spec record; store uuid; j uuid; issuance uuid;
BEGIN
    SELECT id INTO STRICT issuance FROM accounts WHERE purpose='issuance';
    FOR spec IN SELECT * FROM (VALUES
        ('00000000-0000-4000-8000-000000000301'::uuid,'forest_trail','솔숲 채집길','field_stream','ITEM_TRAIL_SIGN'),
        ('00000000-0000-4000-8000-000000000302'::uuid,'beach_walk','해변 산책로와 카페거리','market','ITEM_SHELL_CART'),
        ('00000000-0000-4000-8000-000000000303'::uuid,'plaza_stage','마을 광장 이벤트존','market','ITEM_STAGE')
    ) AS s(id,zone,name,kind,asset) LOOP
        INSERT INTO accounts(purpose) VALUES('storage') RETURNING id INTO store;
        INSERT INTO spaces(id,town_id,zone,name,kind,storage,resident_permissions)
            VALUES(spec.id,'00000000-0000-4000-8000-000000000001',spec.zone,spec.name,spec.kind,store,'{enter,act,host}');
        INSERT INTO journals(kind) VALUES('transfer') RETURNING id INTO j;
        PERFORM move_asset(j,spec.asset,issuance,store,1);
        INSERT INTO placements(space_id,asset,x,y) VALUES(spec.id,spec.asset,2,2);
    END LOOP;
END $$;
INSERT INTO economy_config(action,effective_at,asset,base_units,multiplier,decay_step,decay_factor,max_age,daily_cap)
    VALUES('beach.sell_shell','-infinity','COIN',15,1,'1 day',1,'1 day',300);
-- Simple per-recipe cooldowns are versioned with the recipe. The existing timed
-- chains still use action_timers and keep their original prerequisite records.
ALTER TABLE action_defs ADD COLUMN cooldown_seconds int NOT NULL DEFAULT 0 CHECK(cooldown_seconds>=0);
INSERT INTO action_defs(key,version,skill,facility,space_kinds,consumes,produces,skill_xp,base_xp,coin_config,cooldown_seconds) VALUES
    ('forest.forage',1,NULL,'trail','{field_stream}','[]','[{"asset":"ITEM_MUSHROOM","quantity":1}]','foraging',5,NULL,15),
    ('forest.hardwood',1,'mastery.foraging','trail','{field_stream}','[]','[{"asset":"ITEM_HARDWOOD","quantity":1}]','foraging',8,NULL,120),
    ('beach.gather_shell',1,NULL,'beach_stand','{market}','[]','[{"asset":"ITEM_SHELL","quantity":1}]','foraging',5,NULL,15),
    ('beach.sell_shell',1,NULL,'beach_stand','{market}','[{"asset":"ITEM_SHELL","quantity":1}]','[]','trading',4,'beach.sell_shell',0),
    ('festival.contribute',1,NULL,'stage','{market}','[{"asset":"ITEM_MUSHROOM","quantity":1}]','[]','community',5,NULL,0),
    ('farm.sort_seeds',1,'mastery.farming','farm_plot','{field_stream}','[{"asset":"ITEM_CARROT","quantity":1}]','[{"asset":"ITEM_SEED_CARROT","quantity":3}]','farming',5,NULL,0),
    ('cook.mushroom_soup',1,'mastery.cooking','stove','{kitchen}','[{"asset":"ITEM_MUSHROOM","quantity":2}]','[{"asset":"ITEM_MUSHROOM_SOUP","quantity":1}]','cooking',8,NULL,0),
    ('woodwork.carved_sofa',1,'mastery.woodwork','workbench','{workshop}','[{"asset":"ITEM_HARDWOOD","quantity":1}]','[{"asset":"ITEM_SOFA","quantity":1}]','woodwork',10,NULL,0),
    ('woodwork.shell_chair',1,'recipe.shell_chair','workbench','{workshop}','[{"asset":"ITEM_SHELL","quantity":1},{"asset":"ITEM_WOOD","quantity":1}]','[{"asset":"ITEM_SHELL_CHAIR","quantity":1}]','woodwork',10,NULL,0);
CREATE FUNCTION skill_level(points bigint) RETURNS bigint LANGUAGE sql IMMUTABLE STRICT AS $$
    SELECT 1+points/50
$$;
CREATE FUNCTION unlock_mastery() RETURNS trigger LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
BEGIN
    IF NEW.skill IN ('foraging','farming','cooking','woodwork') AND skill_level(NEW.xp)>=3 THEN
        INSERT INTO character_skills VALUES(NEW.character_id,'mastery.'||NEW.skill,0) ON CONFLICT DO NOTHING;
    END IF;
    RETURN NEW;
END $$;
CREATE TRIGGER unlock_growth_recipes AFTER INSERT OR UPDATE OF xp ON character_skills FOR EACH ROW EXECUTE FUNCTION unlock_mastery();
INSERT INTO character_skills SELECT character_id,'mastery.'||skill,0 FROM character_skills
    WHERE skill IN ('foraging','farming','cooking','woodwork') AND skill_level(xp)>=3 ON CONFLICT DO NOTHING;

CREATE TABLE pets(
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(), character_id uuid NOT NULL UNIQUE REFERENCES characters,
    species text NOT NULL CHECK(species IN ('dog','cat')), affinity int NOT NULL DEFAULT 0 CHECK(affinity>=0),
    last_care_at timestamptz
);
CREATE FUNCTION pet_level(p pets) RETURNS int LANGUAGE sql IMMUTABLE AS $$ SELECT 1+p.affinity/30 $$;
CREATE FUNCTION pet_json(p pets) RETURNS jsonb LANGUAGE sql STABLE SET search_path FROM CURRENT AS $$
    SELECT jsonb_strip_nulls(jsonb_build_object('id',p.id,'species',p.species,'affinity',p.affinity,
        'level',pet_level(p),'next_care_at',p.last_care_at+interval '30 seconds'))
$$;

-- Keep the ordinary action receipt, XP response and persisted run consistent with bonus XP.
ALTER FUNCTION run_action(characters,jsonb) RENAME TO run_action_before_growth;
CREATE FUNCTION run_action(c characters,b jsonb) RETURNS jsonb LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
DECLARE outcome jsonb; skill_name text; bonus int;
BEGIN
    outcome:=run_action_before_growth(c,b);
    skill_name:=outcome#>>'{xp,0,skill}';
    IF skill_name IN ('foraging','farming') THEN
        SELECT least(6,2*(pet_level(p)-1)) INTO bonus FROM pets p WHERE p.character_id=c.id;
        IF bonus>0 THEN
            UPDATE character_skills SET xp=xp+bonus WHERE character_id=c.id AND skill=skill_name;
            outcome:=jsonb_set(outcome,'{xp,0,amount}',to_jsonb((outcome#>>'{xp,0,amount}')::bigint+bonus));
            UPDATE action_runs SET result=outcome WHERE id=(outcome->>'id')::uuid;
        END IF;
    END IF;
    RETURN outcome;
END $$;

CREATE OR REPLACE FUNCTION guard_action_timer() RETURNS trigger LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
DECLARE rule action_timers; last_run timestamptz; prior_time timestamptz; ready_at timestamptz;
BEGIN
    SELECT d.key,coalesce(t.cooldown_seconds,d.cooldown_seconds),t.requires_prior_key,coalesce(t.min_wait_seconds,0)
      INTO rule FROM action_defs d LEFT JOIN action_timers t ON t.action_key=d.key
      WHERE d.id=NEW.definition AND (t.action_key IS NOT NULL OR d.cooldown_seconds>0);
    IF NOT FOUND THEN RETURN NEW; END IF;
    -- run_action already holds the actor's wallet row lock until commit. Each successful
    -- harvest/delivery consumes exactly one of that actor's oldest outstanding starts.
    SELECT max(r.completed_at) INTO last_run FROM action_runs r JOIN action_defs d ON d.id=r.definition
        WHERE r.actor=NEW.actor AND d.key=rule.action_key;
    -- run_action posts this run's XP before inserting the run. Use the level before this cast.
    IF rule.action_key='fish.cast' AND EXISTS (
        SELECT FROM character_skills WHERE character_id=NEW.actor AND skill='fishing'
        AND skill_level(xp-coalesce((NEW.result#>>'{xp,0,amount}')::bigint,0))>=3
    ) THEN rule.cooldown_seconds:=greatest(0,rule.cooldown_seconds-10); END IF;
    ready_at:=last_run+make_interval(secs=>rule.cooldown_seconds);
    IF rule.requires_prior_key IS NOT NULL THEN
        SELECT r.id,r.completed_at INTO NEW.prior_run_id,prior_time
        FROM action_runs r JOIN action_defs d ON d.id=r.definition
        WHERE r.actor=NEW.actor AND d.key=rule.requires_prior_key
          AND NOT EXISTS (SELECT FROM action_runs done WHERE done.prior_run_id=r.id)
        ORDER BY r.completed_at,r.id LIMIT 1;
        IF NOT FOUND THEN RAISE EXCEPTION 'invalid_inputs'; END IF;
        ready_at:=greatest(ready_at,prior_time+make_interval(secs=>rule.min_wait_seconds));
    END IF;
    IF ready_at>NEW.completed_at THEN
        RAISE EXCEPTION 'rate_limited' USING HINT=greatest(1,ceil(extract(epoch FROM ready_at-clock_timestamp()))::int)::text;
    END IF;
    RETURN NEW;
END $$;

CREATE TABLE home_tiers(
    tier int PRIMARY KEY, width int NOT NULL CHECK(width>0), height int NOT NULL CHECK(height>0),
    coins int NOT NULL CHECK(coins>=0), wood int NOT NULL CHECK(wood>=0)
);
INSERT INTO home_tiers VALUES (1,12,10,0,0),(2,16,12,100,2),(3,20,14,250,5);
ALTER TABLE spaces ADD COLUMN home_tier int REFERENCES home_tiers;
CREATE FUNCTION size_new_home() RETURNS trigger LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
BEGIN
    IF NEW.home_character_id IS NOT NULL THEN
        SELECT tier,width,height INTO NEW.home_tier,NEW.tile_width,NEW.tile_height FROM home_tiers WHERE tier=1;
    END IF;
    RETURN NEW;
END $$;
CREATE TRIGGER size_new_home BEFORE INSERT ON spaces FOR EACH ROW EXECUTE FUNCTION size_new_home();
-- Preserve the full rotated footprint of any furniture placed before this migration.
WITH occupied AS (
    SELECT p.space_id,max(p.x+CASE WHEN p.rotation IN(90,270) THEN f.footprint_h ELSE f.footprint_w END) AS w,
           max(p.y+CASE WHEN p.rotation IN(90,270) THEN f.footprint_w ELSE f.footprint_h END) AS h
    FROM placements p JOIN facilities f USING(asset) GROUP BY p.space_id
)
UPDATE spaces s SET home_tier=1,
    tile_width=greatest(t.width,(SELECT w FROM occupied WHERE space_id=s.id)),
    tile_height=greatest(t.height,(SELECT h FROM occupied WHERE space_id=s.id))
FROM home_tiers t WHERE t.tier=1 AND s.home_character_id IS NOT NULL;

CREATE TABLE quest_defs(
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(), key text NOT NULL UNIQUE, title text NOT NULL,
    story_step integer UNIQUE CHECK(story_step BETWEEN 1 AND 5), target int NOT NULL CHECK(target>0),
    coin_rule text NOT NULL, reward_xp int NOT NULL CHECK(reward_xp>0), reward_item text REFERENCES assets,
    recipe text
);
CREATE TABLE character_quests(
    character_id uuid REFERENCES characters, quest_id uuid REFERENCES quest_defs, period date NOT NULL,
    journal_id uuid NOT NULL UNIQUE REFERENCES journals, claimed_at timestamptz NOT NULL DEFAULT statement_timestamp(),
    PRIMARY KEY(character_id,quest_id,period)
);
WITH defs(key,title,step,target,coins,xp,item,recipe) AS (VALUES
    ('daily.gather','오늘의 채집',NULL::int,2,10,10,'ITEM_MUSHROOM',NULL::text),
    ('daily.fish','오늘의 낚시',NULL,1,10,10,NULL,NULL),
    ('daily.delivery','오늘의 배달',NULL,1,15,15,'ITEM_FLOUR',NULL),
    ('story.home','마이홈 첫 가구',1,1,15,20,'ITEM_FLOUR',NULL),
    ('story.bread','첫 빵 굽기',2,1,15,25,'ITEM_HARDWOOD',NULL),
    ('story.order','첫 이웃 의뢰 납품',3,1,20,30,'ITEM_MEAL',NULL),
    ('story.pet','반려동물과의 첫날',4,1,20,35,'ITEM_SHELL','recipe.shell_chair'),
    ('story.coupon','첫 쿠폰 발급',5,1,25,40,'ITEM_HARDWOOD',NULL)
), cfg AS (
    INSERT INTO economy_config(action,effective_at,asset,base_units,multiplier,decay_step,decay_factor,max_age,daily_cap)
        SELECT 'quest.'||key,'-infinity','COIN',coins,1,'1 day',1,'1 day',coins FROM defs RETURNING action
)
INSERT INTO quest_defs(key,title,story_step,target,coin_rule,reward_xp,reward_item,recipe)
    SELECT d.key,d.title,d.step,d.target,c.action,d.xp,d.item,d.recipe FROM defs d JOIN cfg c ON c.action='quest.'||d.key;

CREATE FUNCTION quest_period(q quest_defs) RETURNS date LANGUAGE sql STABLE AS $$
    SELECT CASE WHEN q.story_step IS NULL THEN (statement_timestamp() AT TIME ZONE 'Asia/Seoul')::date ELSE '-infinity'::date END
$$;
CREATE FUNCTION quest_progress(c characters,q quest_defs) RETURNS integer LANGUAGE plpgsql STABLE SET search_path FROM CURRENT AS $$
DECLARE n bigint; start_at timestamptz:=date_trunc('day',statement_timestamp(),'Asia/Seoul');
BEGIN
    IF q.story_step IS NULL THEN
        SELECT count(*) INTO n FROM action_runs r JOIN action_defs d ON d.id=r.definition
        WHERE r.actor=c.id AND r.completed_at>=start_at AND r.completed_at<start_at+interval '24 hours' AND CASE q.key
            WHEN 'daily.gather' THEN d.key IN ('gather.wood','forest.forage','forest.hardwood','beach.gather_shell')
            WHEN 'daily.fish' THEN d.key='fish.cast' WHEN 'daily.delivery' THEN d.key='errand.deliver' END;
    ELSIF q.key='story.home' THEN
        SELECT count(*) INTO n FROM placements p JOIN spaces s ON s.id=p.space_id JOIN facilities f USING(asset)
        WHERE s.home_character_id=c.id AND p.owner_character_id=c.id AND f.kind IN ('decor','table');
    ELSIF q.key='story.bread' THEN
        SELECT count(*) INTO n FROM action_runs r JOIN action_defs d ON d.id=r.definition WHERE r.actor=c.id AND d.key='bake.bread';
    ELSIF q.key='story.order' THEN SELECT count(*) INTO n FROM orders WHERE worker=c.id AND status='fulfilled';
    ELSIF q.key='story.pet' THEN SELECT count(*) INTO n FROM pets WHERE character_id=c.id;
    ELSIF q.key='story.coupon' THEN SELECT count(*) INTO n FROM rewards.redemptions WHERE owner_id=c.owner_id AND status IN ('issued','used');
    END IF;
    RETURN least(q.target,n);
END $$;
CREATE FUNCTION quest_json(c characters,q quest_defs) RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path FROM CURRENT AS $$
DECLARE progress int; state text; cfg economy_config;
BEGIN
    cfg:=game_reward(q.coin_rule);
    IF EXISTS(SELECT FROM character_quests WHERE character_id=c.id AND quest_id=q.id AND period=quest_period(q)) THEN
        state:='claimed';progress:=q.target;
    ELSIF q.story_step>1 AND NOT EXISTS(
        SELECT FROM character_quests cq JOIN quest_defs prev ON prev.id=cq.quest_id
        WHERE cq.character_id=c.id AND prev.story_step=q.story_step-1
    ) THEN state:='locked';progress:=0;
    ELSE
        progress:=quest_progress(c,q);
        state:=CASE WHEN progress=q.target THEN 'ready' ELSE 'active' END;
    END IF;
    RETURN jsonb_strip_nulls(jsonb_build_object('id',q.id,'key',q.key,'title',q.title,'story_step',q.story_step,
        'progress',progress,'target',q.target,'status',state,'reward',jsonb_build_object('coins',cfg.base_units,
        'xp',q.reward_xp,'item',q.reward_item,'recipe',q.recipe)));
END $$;
CREATE FUNCTION claim_quest(c characters,qid uuid) RETURNS jsonb LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
DECLARE q quest_defs; state text; issuance uuid; j uuid; cfg economy_config;
BEGIN
    SELECT * INTO q FROM quest_defs WHERE id=qid;
    IF NOT FOUND THEN RAISE EXCEPTION 'not_found'; END IF;
    state:=quest_json(c,q)->>'status';
    IF state='claimed' THEN RAISE EXCEPTION 'quest_already_claimed'; END IF;
    IF state<>'ready' THEN RAISE EXCEPTION 'quest_not_ready'; END IF;
    SELECT id INTO STRICT issuance FROM accounts WHERE purpose='issuance';
    cfg:=game_reward(q.coin_rule);
    INSERT INTO journals(kind) VALUES('transfer') RETURNING id INTO j;
    INSERT INTO character_quests(character_id,quest_id,period,journal_id) VALUES(c.id,q.id,quest_period(q),j);
    PERFORM move_asset(j,cfg.asset,issuance,c.wallet,cfg.base_units);
    IF q.reward_item IS NOT NULL THEN PERFORM move_asset(j,q.reward_item,issuance,c.wallet,1); END IF;
    INSERT INTO character_skills VALUES(c.id,'quest',q.reward_xp) ON CONFLICT(character_id,skill)
        DO UPDATE SET xp=character_skills.xp+excluded.xp;
    IF q.recipe IS NOT NULL THEN INSERT INTO character_skills VALUES(c.id,q.recipe,0) ON CONFLICT DO NOTHING; END IF;
    RETURN quest_json(c,q);
END $$;

CREATE FUNCTION care_for_pet(c characters,pid uuid,activity text) RETURNS jsonb LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
DECLARE p pets; next_at timestamptz; j uuid;
BEGIN
    SELECT * INTO p FROM pets WHERE id=pid AND character_id=c.id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'not_found'; END IF;
    next_at:=p.last_care_at+interval '30 seconds';
    IF next_at>clock_timestamp() THEN RAISE EXCEPTION 'rate_limited' USING
        HINT=greatest(1,ceil(extract(epoch FROM next_at-clock_timestamp()))::int)::text; END IF;
    IF activity='feed' THEN
        INSERT INTO journals(kind) VALUES('consumption') RETURNING id INTO j;
        PERFORM move_asset(j,'ITEM_MEAL',c.wallet,(SELECT id FROM accounts WHERE purpose='sink'),1);
    END IF;
    UPDATE pets SET affinity=affinity+10,last_care_at=clock_timestamp() WHERE id=p.id RETURNING * INTO p;
    RETURN pet_json(p);
END $$;

CREATE FUNCTION home_json(s spaces) RETURNS jsonb LANGUAGE sql STABLE SET search_path FROM CURRENT AS $$
    SELECT jsonb_strip_nulls(jsonb_build_object('id',s.id,'tier',s.home_tier,'width',s.tile_width,'height',s.tile_height,
        'next_cost',(SELECT jsonb_build_object('coins',t.coins,'wood',t.wood) FROM home_tiers t WHERE tier=s.home_tier+1)))
$$;
CREATE FUNCTION upgrade_home(c characters) RETURNS jsonb LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
DECLARE s spaces; next_tier home_tiers; j uuid; sink uuid;
BEGIN
    SELECT * INTO STRICT s FROM spaces WHERE home_character_id=c.id FOR UPDATE;
    SELECT * INTO next_tier FROM home_tiers WHERE tier=s.home_tier+1;
    IF NOT FOUND THEN RAISE EXCEPTION 'home_max_tier'; END IF;
    SELECT id INTO STRICT sink FROM accounts WHERE purpose='sink';
    INSERT INTO journals(kind) VALUES('consumption') RETURNING id INTO j;
    PERFORM move_asset(j,'COIN',c.wallet,sink,next_tier.coins);
    PERFORM move_asset(j,'ITEM_WOOD',c.wallet,sink,next_tier.wood);
    UPDATE spaces SET home_tier=next_tier.tier,tile_width=greatest(tile_width,next_tier.width),
        tile_height=greatest(tile_height,next_tier.height) WHERE id=s.id RETURNING * INTO s;
    RETURN home_json(s);
END $$;

CREATE FUNCTION public.growth_read(op text,target uuid,params jsonb) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path FROM CURRENT AS $$
DECLARE c characters; week_start timestamptz:=date_trunc('week',statement_timestamp(),'Asia/Seoul'); total_xp bigint;
BEGIN
    SELECT * INTO c FROM characters WHERE owner_id=auth.uid();
    IF NOT FOUND THEN RAISE EXCEPTION 'unauthorized'; END IF;
    IF op IS DISTINCT FROM 'listQuests' OR target IS NOT NULL OR params IS DISTINCT FROM '{}'::jsonb THEN RAISE EXCEPTION 'invalid_request'; END IF;
    SELECT coalesce(sum(xp),0) INTO total_xp FROM character_skills WHERE character_id=c.id;
    RETURN jsonb_strip_nulls(jsonb_build_object(
        'day',(statement_timestamp() AT TIME ZONE 'Asia/Seoul')::date,
        'items',(SELECT jsonb_agg(quest_json(c,q) ORDER BY q.story_step NULLS FIRST,q.key) FROM quest_defs q),
        'xp',total_xp,'level',1+total_xp/100,
        'skills',(SELECT jsonb_agg(jsonb_build_object('skill',k,'xp',coalesce(s.xp,0),'level',skill_level(coalesce(s.xp,0))) ORDER BY k)
            FROM unnest(ARRAY['foraging','farming','fishing','cooking','woodwork']) k
            LEFT JOIN character_skills s ON s.character_id=c.id AND s.skill=k),
        'pet',(SELECT pet_json(p) FROM pets p WHERE p.character_id=c.id),
        'home',(SELECT home_json(s) FROM spaces s WHERE s.home_character_id=c.id),
        'festival',(SELECT jsonb_build_object('target',30,'contributions',count(*),'mine',count(*) FILTER(WHERE r.actor=c.id),
            'ends_at',week_start+interval '168 hours') FROM action_runs r JOIN action_defs d ON d.id=r.definition
            JOIN spaces s ON s.id=r.space_id WHERE d.key='festival.contribute' AND s.town_id=c.town_id
            AND r.completed_at>=week_start AND r.completed_at<week_start+interval '168 hours')
    ));
END $$;
CREATE FUNCTION public.growth_command(op text,target uuid,body jsonb,request_key uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path FROM CURRENT AS $$
DECLARE c characters; receipt command_receipts; payload jsonb:=jsonb_build_array(target,body); result jsonb; fault text; p pets;
BEGIN
    SELECT * INTO c FROM characters WHERE owner_id=auth.uid();
    IF NOT FOUND THEN RAISE EXCEPTION 'unauthorized'; END IF;
    IF request_key IS NULL OR op IS NULL OR op NOT IN ('claimQuest','adoptPet','carePet','upgradeHome')
      OR jsonb_typeof(body) IS DISTINCT FROM 'object' OR (op IN ('claimQuest','carePet'))<>(target IS NOT NULL)
    THEN RAISE EXCEPTION 'invalid_request'; END IF;
    IF op IN ('claimQuest','upgradeHome') AND body<>'{}' OR op='adoptPet' AND body NOT IN ('{"species":"cat"}','{"species":"dog"}')
        OR op='carePet' AND body NOT IN ('{"activity":"walk"}','{"activity":"feed"}') THEN RAISE EXCEPTION 'invalid_request'; END IF;

    -- Use the same space-before-wallet lock order as place_item. The wallet serializes
    -- this actor's actions, distinct claim keys, pet mutations and command receipts.
    IF op='upgradeHome' THEN PERFORM id FROM spaces WHERE home_character_id=c.id FOR UPDATE; END IF;
    PERFORM id FROM accounts WHERE id=c.wallet FOR UPDATE;
    SELECT * INTO receipt FROM command_receipts WHERE actor=c.id AND command=op AND key=request_key;
    IF FOUND THEN
        IF receipt.request<>payload THEN RAISE EXCEPTION 'request_payload_conflict'; END IF;
        RETURN jsonb_build_object('replay',true,'data',receipt.result,'failure',receipt.failure);
    END IF;
    BEGIN
        CASE op
          WHEN 'claimQuest' THEN result:=claim_quest(c,target);
          WHEN 'adoptPet' THEN
            INSERT INTO pets(character_id,species) VALUES(c.id,body->>'species') ON CONFLICT(character_id) DO NOTHING RETURNING * INTO p;
            IF NOT FOUND THEN RAISE EXCEPTION 'pet_already_adopted'; END IF;
            result:=pet_json(p);
          WHEN 'carePet' THEN result:=care_for_pet(c,target,body->>'activity');
          WHEN 'upgradeHome' THEN result:=upgrade_home(c);
        END CASE;
    EXCEPTION WHEN raise_exception THEN
        IF SQLERRM NOT IN ('quest_not_ready','quest_already_claimed','pet_already_adopted','home_max_tier',
                           'not_found','insufficient_balance') THEN RAISE; END IF;
        fault:=SQLERRM;
    END;
    INSERT INTO command_receipts VALUES(c.id,op,request_key,payload,coalesce(result,'null'::jsonb),fault);
    RETURN jsonb_build_object('replay',false,'data',result,'failure',fault);
END $$;

ALTER TABLE home_tiers ENABLE ROW LEVEL SECURITY;
ALTER TABLE pets ENABLE ROW LEVEL SECURITY;
ALTER TABLE quest_defs ENABLE ROW LEVEL SECURITY;
ALTER TABLE character_quests ENABLE ROW LEVEL SECURITY;
CREATE POLICY home_tier_read ON home_tiers FOR SELECT TO authenticated USING(auth.uid() IS NOT NULL);
CREATE POLICY quest_def_read ON quest_defs FOR SELECT TO authenticated USING(auth.uid() IS NOT NULL);
CREATE POLICY pet_owner_read ON pets FOR SELECT TO authenticated USING(character_id=my_character());
CREATE POLICY quest_owner_read ON character_quests FOR SELECT TO authenticated USING(character_id=my_character());
REVOKE ALL ON home_tiers,pets,quest_defs,character_quests FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON home_tiers,pets,quest_defs,character_quests TO authenticated;
REVOKE ALL ON FUNCTION skill_level(bigint),unlock_mastery(),pet_level(pets),pet_json(pets),run_action(characters,jsonb),
    size_new_home(),quest_period(quest_defs),quest_progress(characters,quest_defs),quest_json(characters,quest_defs),
    claim_quest(characters,uuid),care_for_pet(characters,uuid,text),home_json(spaces),upgrade_home(characters),
    public.growth_read(text,uuid,jsonb),public.growth_command(text,uuid,jsonb,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.growth_read(text,uuid,jsonb),public.growth_command(text,uuid,jsonb,uuid) TO authenticated;
COMMIT;
