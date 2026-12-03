BEGIN;
SET LOCAL search_path = world,economy,pg_catalog,pg_temp;

ALTER TABLE spaces
    ADD COLUMN zone text,
    ADD COLUMN is_indoor boolean NOT NULL DEFAULT false,
    ADD COLUMN parent_space_id uuid REFERENCES spaces,
    ADD COLUMN door_x int CHECK (door_x >= 0),
    ADD COLUMN door_y int CHECK (door_y >= 0),
    ADD COLUMN home_character_id uuid UNIQUE REFERENCES characters,
    ADD CHECK ((door_x IS NULL) = (door_y IS NULL)),
    ADD CHECK (door_x IS NULL OR parent_space_id IS NOT NULL);
ALTER TABLE facilities
    ADD COLUMN footprint_w int NOT NULL DEFAULT 1 CHECK (footprint_w > 0),
    ADD COLUMN footprint_h int NOT NULL DEFAULT 1 CHECK (footprint_h > 0);

INSERT INTO assets(code,kind)
SELECT asset,'item' FROM unnest(ARRAY[
    'ITEM_SEED_CARROT','ITEM_SEEDLING','ITEM_CARROT','ITEM_FISH','ITEM_FLOUR','ITEM_BREAD',
    'ITEM_FISH_STEW','ITEM_PARCEL','ITEM_BED','ITEM_SOFA','ITEM_BOOKSHELF','ITEM_RUG','ITEM_CHAIR',
    'ITEM_OVEN','ITEM_FARM_PLOT','ITEM_PIER','ITEM_MARKET_STALL'
]) AS a(asset);
INSERT INTO facilities(asset,kind,footprint_w,footprint_h) VALUES
    ('ITEM_BED','decor',1,2),('ITEM_SOFA','decor',2,1),('ITEM_BOOKSHELF','decor',2,1),
    ('ITEM_RUG','decor',2,2),('ITEM_CHAIR','decor',1,1),('ITEM_OVEN','oven',1,1),
    ('ITEM_FARM_PLOT','farm_plot',1,1),('ITEM_PIER','pier',1,1),('ITEM_MARKET_STALL','market_stall',1,1);
INSERT INTO food_rules(asset,multiplier,uses) VALUES ('ITEM_BREAD',2,1),('ITEM_FISH_STEW',2,2);

-- Serialize placements per space. The existing UNIQUE constraint still protects anchor tiles;
-- this check also includes rotated footprints and the far edge of the map.
CREATE FUNCTION guard_placement_footprint() RETURNS trigger LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
DECLARE room spaces; w int; h int;
BEGIN
    SELECT * INTO STRICT room FROM spaces WHERE id=NEW.space_id FOR UPDATE;
    SELECT CASE WHEN NEW.rotation IN (90,270) THEN footprint_h ELSE footprint_w END,
           CASE WHEN NEW.rotation IN (90,270) THEN footprint_w ELSE footprint_h END
        INTO STRICT w,h FROM facilities WHERE asset=NEW.asset;
    IF NEW.x<0 OR NEW.y<0 OR NEW.x>room.tile_width-w OR NEW.y>room.tile_height-h THEN
        RAISE EXCEPTION 'invalid_request';
    END IF;
    IF EXISTS (
        SELECT FROM placements p JOIN facilities f ON f.asset=p.asset
        WHERE p.space_id=NEW.space_id AND p.id<>NEW.id
          AND p.x < NEW.x+w AND p.y < NEW.y+h
          AND NEW.x < p.x+CASE WHEN p.rotation IN (90,270) THEN f.footprint_h ELSE f.footprint_w END
          AND NEW.y < p.y+CASE WHEN p.rotation IN (90,270) THEN f.footprint_w ELSE f.footprint_h END
    ) THEN RAISE EXCEPTION 'tile_occupied'; END IF;
    RETURN NEW;
END $$;
CREATE TRIGGER check_placement_footprint BEFORE INSERT OR UPDATE OF space_id,asset,x,y,rotation ON placements
FOR EACH ROW EXECUTE FUNCTION guard_placement_footprint();

-- kind is part of the public API enum. zone distinguishes destinations within that kind.
DO $$
DECLARE s record; store uuid; place uuid; j uuid; issuance uuid;
    prefix constant text:='00000000-0000-4000-8000-000000000';
BEGIN
    SELECT id INTO STRICT issuance FROM accounts WHERE purpose='issuance';
    FOR s IN SELECT * FROM (VALUES
        (201,'farm','텃밭','field_stream',NULL::int,NULL::int,NULL::int,'ITEM_FARM_PLOT'),
        (202,'pier','강변 낚시터','field_stream',NULL,NULL,NULL,'ITEM_PIER'),
        (203,'stall','플리마켓 노점','market',NULL,NULL,NULL,'ITEM_MARKET_STALL'),
        (204,'alley','버거 골목','market',NULL,NULL,NULL,NULL),
        (205,'burger_interior','버거집 내부','kitchen',204,2,3,'ITEM_STOVE'),
        (206,'bakery','베이커리','kitchen',204,6,3,'ITEM_OVEN'),
        (207,'cafe','카페','kitchen',204,10,3,'ITEM_TABLE'),
        (208,'workshop_interior','공방 내부','workshop',103,3,2,'ITEM_BENCH'),
        (209,'neighbor_home','이웃집','home',204,12,6,'ITEM_RUG')
    ) AS spec(num,zone,name,kind,parent,x,y,fixture) ORDER BY num LOOP
        INSERT INTO accounts(purpose) VALUES('storage') RETURNING id INTO store;
        INSERT INTO spaces(id,town_id,name,kind,zone,is_indoor,parent_space_id,door_x,door_y,storage,resident_permissions)
            VALUES ((prefix||s.num)::uuid,'00000000-0000-4000-8000-000000000001',s.name,s.kind,s.zone,
                s.parent IS NOT NULL,(prefix||s.parent)::uuid,s.x,s.y,store,ARRAY['enter','act','host'])
            RETURNING id INTO place;
        IF s.fixture IS NOT NULL THEN
            INSERT INTO journals(kind) VALUES('transfer') RETURNING id INTO j;
            PERFORM move_asset(j,s.fixture,issuance,store,1);
            INSERT INTO placements(space_id,asset,x,y) VALUES(place,s.fixture,2,2);
        END IF;
    END LOOP;
END $$;

CREATE FUNCTION create_character_home(c characters) RETURNS void LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
DECLARE store uuid; home_id uuid; entrance uuid;
BEGIN
    INSERT INTO accounts(purpose) VALUES('storage') RETURNING id INTO store;
    SELECT id INTO entrance FROM spaces WHERE town_id=c.town_id AND kind='shop' ORDER BY id LIMIT 1;
    INSERT INTO spaces(town_id,name,kind,zone,is_indoor,home_character_id,storage,resident_permissions,
                       parent_space_id,door_x,door_y)
        VALUES(c.town_id,'마이홈','home','home',true,c.id,store,'{}',
            entrance,CASE WHEN entrance IS NOT NULL THEN 2 END,CASE WHEN entrance IS NOT NULL THEN 2 END) RETURNING id INTO home_id;
    INSERT INTO space_grants VALUES(home_id,c.id,ARRAY['enter','act','place','host']);
END $$;
CREATE FUNCTION create_home_on_enroll() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path FROM CURRENT AS $$
BEGIN
    PERFORM create_character_home(NEW);
    RETURN NEW;
END $$;
CREATE TRIGGER create_home_on_enroll AFTER INSERT ON characters FOR EACH ROW EXECUTE FUNCTION create_home_on_enroll();
SELECT create_character_home(c) FROM characters c;

-- Errands supply the first seeds and flour without changing any player's starting wallet.
-- Harvest returns a seed for the next planting. A parcel is picked up at a stall and
-- delivered to a household; these actions share the same journal and XP path as crafting.
WITH recipes(key,kinds,facility,consumes,produces,skill,xp,coins) AS (VALUES
    ('farm.plant','{field_stream}','farm_plot','[{"asset":"ITEM_SEED_CARROT","quantity":1}]','[{"asset":"ITEM_SEEDLING","quantity":1}]','farming',3,5),
    ('farm.harvest','{field_stream}','farm_plot','[{"asset":"ITEM_SEEDLING","quantity":1}]','[{"asset":"ITEM_CARROT","quantity":1},{"asset":"ITEM_SEED_CARROT","quantity":1}]','farming',6,20),
    ('fish.cast','{field_stream}','pier','[]','[{"asset":"ITEM_FISH","quantity":1}]','fishing',5,15),
    ('bake.bread','{kitchen}','oven','[{"asset":"ITEM_FLOUR","quantity":1}]','[{"asset":"ITEM_BREAD","quantity":1}]','baking',6,15),
    ('cook.fish_stew','{kitchen}','stove','[{"asset":"ITEM_FISH","quantity":1},{"asset":"ITEM_CARROT","quantity":1}]','[{"asset":"ITEM_FISH_STEW","quantity":1}]','cooking',8,20),
    ('woodwork.chair','{workshop}','workbench','[{"asset":"ITEM_WOOD","quantity":1}]','[{"asset":"ITEM_CHAIR","quantity":1}]','woodwork',5,10),
    ('woodwork.bed','{workshop}','workbench','[{"asset":"ITEM_WOOD","quantity":3}]','[{"asset":"ITEM_BED","quantity":1}]','woodwork',10,20),
    ('woodwork.bookshelf','{workshop}','workbench','[{"asset":"ITEM_WOOD","quantity":3}]','[{"asset":"ITEM_BOOKSHELF","quantity":1}]','woodwork',10,20),
    ('woodwork.sofa','{workshop}','workbench','[{"asset":"ITEM_WOOD","quantity":4}]','[{"asset":"ITEM_SOFA","quantity":1}]','woodwork',12,25),
    ('errand.pickup','{market}','market_stall','[]','[{"asset":"ITEM_PARCEL","quantity":1}]','delivery',2,5),
    ('errand.deliver','{home}','decor','[{"asset":"ITEM_PARCEL","quantity":1}]','[{"asset":"ITEM_SEED_CARROT","quantity":1},{"asset":"ITEM_FLOUR","quantity":1}]','delivery',5,20),
    ('market.sell_produce','{market}','market_stall','[{"asset":"ITEM_CARROT","quantity":1}]','[]','trading',4,20)
), configs AS (
    INSERT INTO economy_config(action,effective_at,asset,base_units,multiplier,decay_step,decay_factor,max_age,daily_cap)
        SELECT key,'-infinity','COIN',coins,1,'1 day',1,'1 day',300 FROM recipes RETURNING action
)
INSERT INTO action_defs(key,version,facility,space_kinds,consumes,produces,skill_xp,base_xp,coin_config)
    SELECT r.key,1,r.facility,r.kinds::text[],r.consumes::jsonb,r.produces::jsonb,r.skill,r.xp,c.action
    FROM recipes r JOIN configs c ON c.action=r.key;

CREATE TABLE action_timers (
    action_key text PRIMARY KEY,
    cooldown_seconds int NOT NULL CHECK(cooldown_seconds>=0),
    requires_prior_key text CHECK(requires_prior_key<>action_key),
    min_wait_seconds int NOT NULL CHECK(min_wait_seconds>=0),
    CHECK(requires_prior_key IS NOT NULL OR min_wait_seconds=0)
);
INSERT INTO action_timers VALUES ('fish.cast',30,NULL,0),('farm.harvest',5,'farm.plant',60),
                                 ('errand.deliver',5,'errand.pickup',15);
ALTER TABLE action_timers ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON action_timers FROM PUBLIC,anon,authenticated,service_role;
CREATE POLICY timer_read ON action_timers FOR SELECT TO authenticated USING(auth.uid() IS NOT NULL);
GRANT SELECT ON action_timers TO authenticated;

ALTER TABLE action_runs ADD COLUMN prior_run_id uuid UNIQUE REFERENCES action_runs;
CREATE INDEX runs_by_definition_actor_time ON action_runs(actor,definition,completed_at,id);
CREATE FUNCTION guard_action_timer() RETURNS trigger LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
DECLARE rule action_timers; last_run timestamptz; prior_time timestamptz; ready_at timestamptz;
BEGIN
    SELECT t.* INTO rule FROM action_defs d JOIN action_timers t ON t.action_key=d.key WHERE d.id=NEW.definition;
    IF NOT FOUND THEN RETURN NEW; END IF;
    -- run_action already holds the actor's wallet row lock until commit. Each successful
    -- harvest/delivery consumes exactly one of that actor's oldest outstanding starts.
    SELECT max(r.completed_at) INTO last_run FROM action_runs r JOIN action_defs d ON d.id=r.definition
        WHERE r.actor=NEW.actor AND d.key=rule.action_key;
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
CREATE TRIGGER enforce_action_timer BEFORE INSERT ON action_runs FOR EACH ROW EXECUTE FUNCTION guard_action_timer();
REVOKE ALL ON FUNCTION guard_placement_footprint(),create_character_home(characters),create_home_on_enroll(),
    guard_action_timer() FROM PUBLIC,anon,authenticated,service_role;
COMMIT;
