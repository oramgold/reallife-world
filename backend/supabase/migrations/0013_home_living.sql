BEGIN;
SET LOCAL search_path = pg_catalog,world,economy,pg_temp;

-- Tradable dishes use the latest communal action definition. A display-only
-- dish has a consumed ingredient but no inventory product or economic action.
CREATE TABLE world.home_recipes (
    key text PRIMARY KEY, label text NOT NULL, emoji text NOT NULL,
    action_key text UNIQUE,
    product text REFERENCES assets(code) CHECK (left(product,5)='ITEM_'),
    display_ingredient text REFERENCES assets(code) CHECK (left(display_ingredient,5)='ITEM_'),
    CHECK ((action_key IS NOT NULL) = (product IS NOT NULL)),
    CHECK ((action_key IS NULL) = (display_ingredient IS NOT NULL))
);
INSERT INTO home_recipes VALUES
    ('mushroom_soup','솔숲 버섯 수프','🍲','cook.mushroom_soup','ITEM_MUSHROOM_SOUP',NULL),
    ('fish_stew','강변 생선 스튜','🥘','cook.fish_stew','ITEM_FISH_STEW',NULL),
    ('carrot_bread','갓 구운 당근 빵','🥐',NULL,NULL,'ITEM_CARROT');

CREATE TABLE world.home_living (
    character_id uuid PRIMARY KEY REFERENCES characters,
    theme text NOT NULL DEFAULT 'warm_wood' CHECK(theme IN ('warm_wood','forest_study','sunset_bistro')),
    tint text CHECK(tint IN ('#d5ebd8','#ffe0cc','#d2def2')),
    lighting text NOT NULL DEFAULT 'warm' CHECK(lighting IN ('warm','daylight','moonlight')),
    previous_theme jsonb,
    rest_count bigint NOT NULL DEFAULT 0 CHECK(rest_count>=0),
    last_rest date,
    knowledge bigint NOT NULL DEFAULT 0 CHECK(knowledge>=0),
    books text[] NOT NULL DEFAULT '{}',
    plated text REFERENCES home_recipes
);

CREATE FUNCTION world.living_json(actor_id uuid) RETURNS jsonb
LANGUAGE sql STABLE SET search_path FROM CURRENT AS $$
    SELECT jsonb_build_object('themePreset',coalesce(s.theme,'warm_wood'),'floorTintHex',s.tint,
        'lightingId',coalesce(s.lighting,'warm'),'prevSnapshot',s.previous_theme,
        'restCount',coalesce(s.rest_count,0),'restedTodayDay',s.last_rest,
        'knowledgeXp',coalesce(s.knowledge,0),'readBookKeys',coalesce(s.books,'{}'::text[]),
        'platedDish',CASE WHEN r.key IS NOT NULL THEN jsonb_build_object('key',r.key,'label',r.label,'emoji',r.emoji) END)
    FROM (VALUES(actor_id)) a(id) LEFT JOIN home_living s ON s.character_id=a.id
    LEFT JOIN home_recipes r ON r.key=s.plated
$$;

CREATE FUNCTION world.living_owner(target uuid) RETURNS characters
LANGUAGE plpgsql STABLE SET search_path FROM CURRENT AS $$
DECLARE c characters; owner_character uuid;
BEGIN
    SELECT * INTO c FROM characters WHERE owner_id=auth.uid();
    IF NOT FOUND THEN RAISE EXCEPTION 'unauthorized'; END IF;
    SELECT home_character_id INTO owner_character FROM spaces WHERE id=target AND kind='home';
    IF owner_character IS NULL THEN RAISE EXCEPTION 'not_found'; END IF;
    IF owner_character<>c.id THEN RAISE EXCEPTION 'not_permitted'; END IF;
    RETURN c;
END $$;

CREATE FUNCTION public.living_read(op text,target uuid,params jsonb) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path FROM CURRENT AS $$
DECLARE c characters;
BEGIN
    IF op IS DISTINCT FROM 'getHomeLiving' OR params IS DISTINCT FROM '{}'::jsonb THEN RAISE EXCEPTION 'invalid_request'; END IF;
    c:=living_owner(target);
    RETURN living_json(c.id);
END $$;

CREATE FUNCTION world.cook_home_dish(c characters, dish_key text) RETURNS void
LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
DECLARE recipe home_recipes; d action_defs; journal uuid; ingredients jsonb; part jsonb;
    sink uuid; run_id uuid; kitchen uuid;
BEGIN
    SELECT * INTO recipe FROM home_recipes WHERE key=dish_key;
    IF NOT FOUND THEN RAISE EXCEPTION 'invalid_recipe'; END IF;
    IF recipe.action_key IS NULL THEN
        ingredients:=jsonb_build_array(jsonb_build_object('asset',recipe.display_ingredient,'quantity',1));
    ELSE
        SELECT * INTO d FROM action_defs WHERE key=recipe.action_key ORDER BY version DESC LIMIT 1;
        -- Only serve a canonical single-item recipe. An incompatible new
        -- definition must be reviewed before the home can issue that item.
        IF NOT FOUND OR d.produces<>jsonb_build_array(jsonb_build_object('asset',recipe.product,'quantity',1))
            OR jsonb_typeof(d.consumes)<>'array' OR jsonb_array_length(d.consumes)=0
            THEN RAISE EXCEPTION 'invalid_recipe'; END IF;
        IF d.skill IS NOT NULL AND NOT EXISTS (
            SELECT FROM character_skills WHERE character_id=c.id AND skill=d.skill
        ) THEN RAISE EXCEPTION 'missing_skill'; END IF;
        -- The home UI can use only a kitchen the character could cook in directly.
        SELECT s.id INTO kitchen FROM spaces s WHERE s.town_id=c.town_id AND s.kind=ANY(d.space_kinds)
            AND permitted(c,s.id,'act') AND (d.facility IS NULL OR EXISTS (
                SELECT FROM placements p JOIN facilities f USING(asset) WHERE p.space_id=s.id AND f.kind=d.facility))
            ORDER BY s.id LIMIT 1;
        IF NOT FOUND THEN RAISE EXCEPTION 'invalid_facility'; END IF;
        ingredients:=d.consumes;
    END IF;

    SELECT id INTO STRICT sink FROM accounts WHERE purpose='sink';
    INSERT INTO journals(kind) VALUES('consumption') RETURNING id INTO journal;
    FOR part IN SELECT value FROM jsonb_array_elements(ingredients) LOOP
        PERFORM move_asset(journal,part->>'asset',c.wallet,sink,(part->>'quantity')::bigint);
    END LOOP;
    IF recipe.product IS NOT NULL THEN
        PERFORM move_asset(journal,recipe.product,(SELECT id FROM accounts WHERE purpose='issuance'),c.wallet,1);
        -- The real definition/run shares the existing actor-wide cooldown and
        -- prerequisite guards with /actions, including rollback on rejection.
        run_id:=gen_random_uuid();
        INSERT INTO action_runs(id,actor,definition,space_id,result)
            VALUES(run_id,c.id,d.id,kitchen,jsonb_build_object('id',run_id,'status','completed',
                'action_key',d.key,'consumed',ingredients,'produced',d.produces,'xp','[]'::jsonb,
                'effects_used','[]'::jsonb,'effects_created','[]'::jsonb,'journal_id',journal));
    END IF;
    -- The plate displays the last dish cooked; it is not a second inventory item.
    UPDATE home_living SET plated=recipe.key WHERE character_id=c.id;
END $$;

CREATE FUNCTION public.living_command(op text,target uuid,body jsonb,request_key uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path FROM CURRENT AS $$
DECLARE c characters; receipt command_receipts; payload jsonb:=jsonb_build_array(target,body);
    result jsonb; fault text; book text:=body->>'book_key';
BEGIN
    c:=living_owner(target);
    IF op IS NULL OR op NOT IN ('restAtHome','readAtHome','cookAtHome','setHomeTheme','undoHomeTheme')
        OR jsonb_typeof(body) IS DISTINCT FROM 'object' OR request_key IS NULL THEN RAISE EXCEPTION 'invalid_request'; END IF;
    -- Use the same wallet lock as the communal kitchen, market and inventory.
    PERFORM id FROM accounts WHERE id=c.wallet FOR UPDATE;
    SELECT * INTO receipt FROM command_receipts WHERE actor=c.id AND command=op AND key=request_key;
    IF FOUND THEN
        IF receipt.request<>payload THEN RAISE EXCEPTION 'request_payload_conflict'; END IF;
        RETURN jsonb_build_object('replay',true,'data',receipt.result,'failure',receipt.failure);
    END IF;
    BEGIN
        INSERT INTO home_living(character_id) VALUES(c.id) ON CONFLICT DO NOTHING;
        CASE op
        WHEN 'restAtHome' THEN
            IF body<>'{}' THEN RAISE EXCEPTION 'invalid_request'; END IF;
            UPDATE home_living SET rest_count=rest_count+1,last_rest=(clock_timestamp() AT TIME ZONE 'Asia/Seoul')::date
                WHERE character_id=c.id;
        WHEN 'readAtHome' THEN
            IF body-'book_key'<>'{}' OR book IS NULL OR book NOT IN
                ('book.woodcraft','book.seasonal_cook','book.lantern_tales') THEN RAISE EXCEPTION 'invalid_book'; END IF;
            UPDATE home_living SET knowledge=knowledge+10,
                books=CASE WHEN book=ANY(books) THEN books ELSE array_append(books,book) END WHERE character_id=c.id;
        WHEN 'cookAtHome' THEN
            IF body-'dish_key'<>'{}' THEN RAISE EXCEPTION 'invalid_request'; END IF;
            PERFORM cook_home_dish(c,body->>'dish_key');
        WHEN 'setHomeTheme' THEN
            IF body='{}' OR body-ARRAY['themePreset','floorTintHex','lightingId']<>'{}'
                OR (body ? 'themePreset' AND coalesce(body->>'themePreset','') NOT IN ('warm_wood','forest_study','sunset_bistro'))
                OR (body ? 'lightingId' AND coalesce(body->>'lightingId','') NOT IN ('warm','daylight','moonlight'))
                OR body->>'floorTintHex' NOT IN ('#d5ebd8','#ffe0cc','#d2def2') THEN RAISE EXCEPTION 'invalid_request'; END IF;
            UPDATE home_living SET previous_theme=jsonb_build_object('themePreset',theme,'floorTintHex',tint,'lightingId',lighting),
                theme=coalesce(body->>'themePreset',theme),lighting=coalesce(body->>'lightingId',lighting),
                tint=CASE WHEN body ? 'floorTintHex' THEN body->>'floorTintHex' ELSE tint END WHERE character_id=c.id;
        WHEN 'undoHomeTheme' THEN
            IF body<>'{}' THEN RAISE EXCEPTION 'invalid_request'; END IF;
            UPDATE home_living SET theme=previous_theme->>'themePreset',lighting=previous_theme->>'lightingId',
                tint=previous_theme->>'floorTintHex',previous_theme=NULL WHERE character_id=c.id AND previous_theme IS NOT NULL;
        END CASE;
        result:=living_json(c.id);
    EXCEPTION WHEN raise_exception THEN
        IF SQLERRM NOT IN ('invalid_request','invalid_book','invalid_recipe','insufficient_balance','missing_skill','invalid_facility','invalid_inputs') THEN RAISE; END IF;
        fault:=SQLERRM;
    END;
    INSERT INTO command_receipts VALUES(c.id,op,request_key,payload,coalesce(result,'null'::jsonb),fault);
    RETURN jsonb_build_object('replay',false,'data',result,'failure',fault);
END $$;

ALTER TABLE home_living ENABLE ROW LEVEL SECURITY;
ALTER TABLE home_recipes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON home_living,home_recipes FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION living_json(uuid),living_owner(uuid),cook_home_dish(characters,text),
    public.living_read(text,uuid,jsonb),public.living_command(text,uuid,jsonb,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.living_read(text,uuid,jsonb),public.living_command(text,uuid,jsonb,uuid) TO authenticated;
COMMIT;
