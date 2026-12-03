BEGIN;
SET LOCAL search_path = pg_catalog,world,economy,pg_temp;

CREATE TABLE world.npc_defs (
    id uuid PRIMARY KEY, town_id uuid NOT NULL REFERENCES towns, key text NOT NULL UNIQUE,
    name text NOT NULL, role text NOT NULL, location_label text NOT NULL, greeting text NOT NULL,
    favorite_assets text[] NOT NULL, talk_lines text[] NOT NULL CHECK (cardinality(talk_lines)>0)
);
CREATE TABLE world.npc_story_chapters (
    npc_id uuid REFERENCES npc_defs, level int CHECK (level BETWEEN 1 AND 3),
    title text NOT NULL, body text NOT NULL, PRIMARY KEY(npc_id,level)
);
CREATE TABLE world.npc_affinity (
    character_id uuid REFERENCES characters, npc_id uuid REFERENCES npc_defs,
    affinity bigint NOT NULL CHECK (affinity>=0), talked_day date, gifted_day date,
    PRIMARY KEY(character_id,npc_id)
);

INSERT INTO npc_defs(id,town_id,key,name,role,location_label,greeting,favorite_assets,talk_lines)
SELECT id::uuid,'00000000-0000-4000-8000-000000000001',key,name,role,location_label,greeting,favorites,lines FROM (VALUES
    ('92000000-0000-4000-8000-000000000001','npc.doyun','도윤','목공방 장인','해든 목공방 앞',
     '나무결이 오늘따라 참 곱군요. 식탁 하나 깎아볼까요?',ARRAY['ITEM_WOOD','ITEM_HARDWOOD'],
     ARRAY['솔숲에서 가져온 단단한 원목으로 의자를 만들면 10년은 거뜬하답니다.','마을 광장 테이블도 사실 제가 처음 해든 마을에 왔을 때 깎은 거예요.','공방 대패 소리를 듣고 있으면 하루 피로가 스르르 풀리죠.']),
    ('92000000-0000-4000-8000-000000000002','npc.sora','소라','베이커리 & 카페 사장','해든 베이커리 앞',
     '어서 오세요! 방금 오븐에서 고소한 빵이 막 나왔어요.',ARRAY['ITEM_CARROT','ITEM_BREAD','ITEM_MUSHROOM'],
     ARRAY['아침 햇살이 베이커리 창문으로 들어올 때가 하루 중 제일 좋아요.','텃밭에서 갓 뽑은 당근으로 당근 케이크를 구워볼까 고민 중이에요!','비 오는 날엔 따뜻한 버섯 수프랑 갓 구운 빵이 최고죠.']),
    ('92000000-0000-4000-8000-000000000003','npc.minjae','민재','버거 골목 셰프','버거 골목 가게 앞',
     '지글지글! 오늘 패티 굽기가 완벽한데요? 한 입 드셔보실래요?',ARRAY['ITEM_FISH','ITEM_FISH_STEW','ITEM_MUSHROOM_SOUP'],
     ARRAY['강변 낚시터에서 갓 잡은 생선으로 만든 피시 버거, 다음 신메뉴로 어떨까요?','현실에서 맛있는 버거를 먹고 오면 여기 마을에서도 힘이 펄펄 난다던데요!','요리는 타이밍이 생명이에요. 주방 미니게임에서 PERFECT 띄우면 손맛이 끝내주죠!']),
    ('92000000-0000-4000-8000-000000000004','npc.haneul','하늘','광장 & 해변 안내인','해든 광장 분수 옆',
     '오늘 해든 마을 바람이 참 부드럽네요! 해변 산책로도 다녀오셨나요?',ARRAY['ITEM_SHELL','ITEM_TABLE','ITEM_CHAIR'],
     ARRAY['노을 질 때 해변 산책로에 가면 모래사장이 주황빛으로 반짝여서 정말 예뻐요.','마을 광장에서 스페이스바를 눌러 깡총 뛰어보세요! 기분이 한결 가벼워질 거예요.','이웃집 방명록에 따뜻한 한 줄을 남기면 마을 전체가 환해지는 기분이 들어요.'])
) AS residents(id,key,name,role,location_label,greeting,favorites,lines);
INSERT INTO npc_story_chapters(npc_id,level,title,body) VALUES
    ('92000000-0000-4000-8000-000000000001',1,'첫 대패질의 기억','도윤은 도시의 가구 회사를 떠나 해든 마을 바닷바람을 맞으며 작은 목공방을 열었습니다.'),
    ('92000000-0000-4000-8000-000000000001',2,'이웃들과 함께 만든 광장 식탁','마을 사람들이 하나둘 원목을 모아와 광장 공동 식탁을 완성하던 날, 모두가 따뜻한 스튜를 나눠 먹었습니다.'),
    ('92000000-0000-4000-8000-000000000001',3,'해든 마을의 집을 짓는 꿈','당신이 마이홈을 넓혀갈 때마다 도윤은 몰래 가장 튼튼한 서까래를 골라두고 있답니다.'),
    ('92000000-0000-4000-8000-000000000002',1,'새벽 5시의 오븐 불빛','해든 마을에서 가장 먼저 불이 켜지는 곳은 소라의 베이커리입니다. 골목 끝까지 버터 향이 퍼집니다.'),
    ('92000000-0000-4000-8000-000000000002',2,'비밀 레시피 노트','소라의 앞치마 주머니에는 이웃들이 알려준 제철 재료 조합이 빼곡히 적힌 작은 수첩이 들어 있습니다.'),
    ('92000000-0000-4000-8000-000000000002',3,'해든 마을의 작은 축제 티타임','언젠가 광장 축제 날 마을 주민 모두에게 무료로 빵과 커피를 대접하는 것이 소라의 오랜 소원입니다.'),
    ('92000000-0000-4000-8000-000000000003',1,'버거 골목의 불판','민재는 현실과 마을을 잇는 맛있는 한 끼를 만들고 싶어 버거 골목에 작은 주방을 열었습니다.'),
    ('92000000-0000-4000-8000-000000000003',2,'공동 식탁의 단골 요리사','혼자 먹는 밥보다 여럿이 둘러앉아 먹는 식사가 XP도 기분도 두 배라는 걸 민재는 잘 알고 있습니다.'),
    ('92000000-0000-4000-8000-000000000003',3,'전설의 해든 시그니처 버거','당신과 함께 연구한 솔숲 버섯 소스가 들어간 해든 시그니처 버거가 마을 명물이 되었습니다!'),
    ('92000000-0000-4000-8000-000000000004',1,'해든 마을 지도를 그리다','하늘은 광장에서 동쪽 솔숲과 남쪽 해변까지 이어지는 산책길을 직접 표지판으로 이어 놓았습니다.'),
    ('92000000-0000-4000-8000-000000000004',2,'조개 껍데기에 담긴 파도 소리','해변에서 주운 조개를 귀에 대면, 해든 마을이 처음 생겼던 날의 잔잔한 파도 소리가 들린다고 합니다.'),
    ('92000000-0000-4000-8000-000000000004',3,'우리 모두의 해든 마을','하늘은 당신이 마을에 들어온 뒤로 광장에 웃음소리가 훨씬 많아졌다며 진심으로 고마워합니다.');

CREATE FUNCTION world.npc_day(at_time timestamptz) RETURNS date LANGUAGE sql IMMUTABLE STRICT
SET search_path FROM CURRENT AS $$ SELECT (at_time AT TIME ZONE 'Asia/Seoul')::date $$;

CREATE FUNCTION world.npc_summary(n npc_defs,a npc_affinity,today date)
RETURNS jsonb LANGUAGE sql STABLE SET search_path FROM CURRENT AS $$
    SELECT jsonb_build_object('id',n.id,'key',n.key,'name',n.name,'role',n.role,
        'location_label',n.location_label,'affinity',points,'level',lvl,'max_level',3,
        'hearts',least(5,points/20),'talked_today',coalesce(a.talked_day=today,false),
        'gifted_today',coalesce(a.gifted_day=today,false),'favorite_assets',n.favorite_assets,'greeting',n.greeting,
        'story_chapters',(SELECT jsonb_agg(jsonb_build_object('level',s.level,'title',s.title,
            'body',CASE WHEN lvl>=s.level THEN s.body ELSE format('호감도 Lv.%s 달성 시 이야기가 열립니다.',s.level) END,
            'unlocked',lvl>=s.level) ORDER BY s.level) FROM npc_story_chapters s WHERE s.npc_id=n.id))
    FROM (SELECT coalesce(a.affinity,0) AS points) p
    CROSS JOIN LATERAL (SELECT CASE WHEN points>=70 THEN 3 WHEN points>=30 THEN 2 ELSE 1 END AS lvl) levels
$$;

CREATE FUNCTION public.npc_read(op text,target uuid,params jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path FROM CURRENT AS $$
DECLARE c characters; today date:=npc_day(statement_timestamp()); items jsonb;
BEGIN
    SELECT * INTO c FROM characters WHERE owner_id=auth.uid();
    IF NOT FOUND THEN RAISE EXCEPTION 'unauthorized'; END IF;
    IF op IS DISTINCT FROM 'listNpcs' OR target IS NOT NULL OR params IS DISTINCT FROM '{}'::jsonb
        THEN RAISE EXCEPTION 'invalid_request'; END IF;
    SELECT jsonb_agg(npc_summary(n,a,today) ORDER BY n.id) INTO items FROM npc_defs n
        LEFT JOIN npc_affinity a ON a.npc_id=n.id AND a.character_id=c.id WHERE n.town_id=c.town_id;
    RETURN jsonb_build_object('day',today,'items',coalesce(items,'[]'));
END $$;

CREATE FUNCTION public.npc_command(op text,target uuid,body jsonb,request_key uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path FROM CURRENT AS $$
DECLARE c characters; n npc_defs; a npc_affinity; receipt command_receipts;
    payload jsonb:=jsonb_build_array(target,body); result jsonb; fault text;
    today date; talking boolean:=op='talkToNpc'; asset_code text:=body->>'asset';
    favorite boolean; gained int:=10; xp int:=5; j uuid; line_index int;
BEGIN
    SELECT * INTO c FROM characters WHERE owner_id=auth.uid();
    IF NOT FOUND THEN RAISE EXCEPTION 'unauthorized'; END IF;
    IF op IS NULL OR op NOT IN ('talkToNpc','giftToNpc') OR target IS NULL OR request_key IS NULL
        OR jsonb_typeof(body) IS DISTINCT FROM 'object' OR (talking AND body<>'{}')
        OR (NOT talking AND (body-ARRAY['asset','quantity']<>'{}' OR jsonb_typeof(body->'asset') IS DISTINCT FROM 'string'))
        THEN RAISE EXCEPTION 'invalid_request'; END IF;

    -- Serialize with other spends and choose the KST day after acquiring the lock.
    PERFORM id FROM accounts WHERE id=c.wallet FOR UPDATE;
    SELECT * INTO receipt FROM command_receipts WHERE actor=c.id AND command=op AND key=request_key;
    IF FOUND THEN
        IF receipt.request<>payload THEN RAISE EXCEPTION 'request_payload_conflict'; END IF;
        RETURN jsonb_build_object('replay',true,'data',receipt.result,'failure',receipt.failure);
    END IF;
    today:=npc_day(clock_timestamp());
    BEGIN
        SELECT * INTO n FROM npc_defs WHERE town_id=c.town_id AND id=target;
        IF NOT FOUND THEN RAISE EXCEPTION 'not_found'; END IF;
        SELECT * INTO a FROM npc_affinity WHERE character_id=c.id AND npc_id=n.id;
        IF talking THEN
            IF a.talked_day=today THEN RAISE EXCEPTION 'already_talked_today'; END IF;
            line_index:=1+(coalesce(a.affinity,0)/10)%cardinality(n.talk_lines);
            result:=jsonb_build_object('dialogue',n.talk_lines[line_index]);
        ELSE
            IF body->'quantity' IS DISTINCT FROM '1'::jsonb THEN RAISE EXCEPTION 'invalid_gift_quantity'; END IF;
            IF a.gifted_day=today THEN RAISE EXCEPTION 'already_gifted_today'; END IF;
            IF NOT EXISTS (SELECT FROM assets WHERE code=asset_code AND kind='item') THEN
                RAISE EXCEPTION 'insufficient_inventory';
            END IF;
            INSERT INTO journals(kind) VALUES('consumption') RETURNING id INTO j;
            PERFORM move_asset(j,asset_code,c.wallet,(SELECT id FROM accounts WHERE purpose='sink'),1);
            favorite:=asset_code=ANY(n.favorite_assets);
            IF favorite THEN gained:=25; xp:=10; END IF;
            result:=jsonb_build_object('is_favorite',favorite,'reaction',CASE WHEN favorite
                THEN '와!! 제가 제일 좋아하는 거예요! 정말 고마워요! (+25 ♥)'
                ELSE '따뜻한 마음 정말 감사해요. 소중히 간직할게요! (+10 ♥)' END);
        END IF;
        INSERT INTO npc_affinity(character_id,npc_id,affinity,talked_day,gifted_day)
            VALUES(c.id,n.id,gained,CASE WHEN talking THEN today END,CASE WHEN NOT talking THEN today END)
            ON CONFLICT(character_id,npc_id) DO UPDATE SET affinity=npc_affinity.affinity+excluded.affinity,
                talked_day=coalesce(excluded.talked_day,npc_affinity.talked_day),
                gifted_day=coalesce(excluded.gifted_day,npc_affinity.gifted_day) RETURNING * INTO a;
        INSERT INTO character_skills(character_id,skill,xp) VALUES(c.id,'community',xp)
            ON CONFLICT(character_id,skill) DO UPDATE SET xp=character_skills.xp+excluded.xp;
        result:=result||jsonb_build_object('npc',npc_summary(n,a,today),'affinity_gained',gained,'reward_xp',xp);
    EXCEPTION WHEN raise_exception THEN
        IF SQLERRM='insufficient_balance' THEN fault:='insufficient_inventory';
        ELSIF SQLERRM IN ('not_found','already_talked_today','already_gifted_today','insufficient_inventory','invalid_gift_quantity')
            THEN fault:=SQLERRM;
        ELSE RAISE;
        END IF;
        result:=NULL;
    END;
    INSERT INTO command_receipts VALUES(c.id,op,request_key,payload,coalesce(result,'null'::jsonb),fault);
    RETURN jsonb_build_object('replay',false,'data',result,'failure',fault);
END $$;

ALTER TABLE npc_defs ENABLE ROW LEVEL SECURITY;
ALTER TABLE npc_story_chapters ENABLE ROW LEVEL SECURITY;
ALTER TABLE npc_affinity ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON npc_defs,npc_story_chapters,npc_affinity FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION npc_day(timestamptz),npc_summary(npc_defs,npc_affinity,date),
    public.npc_read(text,uuid,jsonb),public.npc_command(text,uuid,jsonb,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.npc_read(text,uuid,jsonb),public.npc_command(text,uuid,jsonb,uuid) TO authenticated;
COMMIT;
