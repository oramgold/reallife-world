BEGIN;
SET LOCAL search_path = pg_catalog,world,economy,pg_temp;

-- Home recipes correspond to the ingredients shown by HOME_DISHES. They are
-- independent of the public kitchen action definitions and never issue coins.
CREATE TABLE world.home_recipes (
    key text PRIMARY KEY, label text NOT NULL, emoji text NOT NULL,
    ingredient text NOT NULL REFERENCES assets(code) CHECK (left(ingredient,5)='ITEM_'),
    quantity int NOT NULL CHECK(quantity>0),
    product text NOT NULL REFERENCES assets(code) CHECK (left(product,5)='ITEM_')
);
INSERT INTO home_recipes VALUES
    ('mushroom_soup','솔숲 버섯 수프','🍲','ITEM_MUSHROOM',2,'ITEM_MUSHROOM_SOUP'),
    ('fish_stew','강변 생선 스튜','🥘','ITEM_FISH',1,'ITEM_FISH_STEW'),
    ('carrot_bread','갓 구운 당근 빵','🥐','ITEM_CARROT',1,'ITEM_BREAD');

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
DECLARE recipe home_recipes; journal uuid;
BEGIN
    SELECT * INTO recipe FROM home_recipes WHERE key=dish_key;
    IF NOT FOUND THEN RAISE EXCEPTION 'invalid_recipe'; END IF;
    INSERT INTO journals(kind) VALUES('consumption') RETURNING id INTO journal;
    PERFORM move_asset(journal,recipe.ingredient,c.wallet,(SELECT id FROM accounts WHERE purpose='sink'),recipe.quantity);
    PERFORM move_asset(journal,recipe.product,(SELECT id FROM accounts WHERE purpose='issuance'),c.wallet,1);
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
        IF SQLERRM NOT IN ('invalid_request','invalid_book','invalid_recipe','insufficient_balance') THEN RAISE; END IF;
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
