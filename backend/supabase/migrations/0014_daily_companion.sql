BEGIN;
SET LOCAL search_path = pg_catalog,world,economy,pg_temp;

CREATE TABLE world.daily_profiles (
  character_id uuid PRIMARY KEY REFERENCES characters,
  nickname text NOT NULL CHECK (char_length(nickname) BETWEEN 1 AND 16),
  preferred_goal text, budget int
);
CREATE TABLE world.daily_templates (
  key text PRIMARY KEY, goal text NOT NULL, title text NOT NULL, instruction text NOT NULL, skill text NOT NULL
);
INSERT INTO daily_templates VALUES
 ('walk.sound','walk','소리를 찾는 산책','편한 속도로 걸으며 마음에 드는 소리를 하나 찾아보세요. 실내에서도 좋아요.','foraging'),
 ('walk.color','walk','오늘의 색 산책','걷는 동안 같은 색 물건 세 개를 찾아보세요. 집 안에서도 할 수 있어요.','foraging'),
 ('walk.route','walk','내 동네 탐험가','익숙한 길이나 복도를 걸으며 평소에 지나쳤던 것을 하나 살펴보세요.','foraging'),
 ('learn.page','learn','한 쪽의 발견','궁금한 주제의 글을 읽고 기억하고 싶은 문장을 한 줄 적어보세요.','codex'),
 ('learn.explain','learn','오늘의 작은 선생님','최근 배운 것 하나를 골라 내 말로 설명해 보세요.','codex'),
 ('learn.word','learn','단어 수집가','새로운 단어 하나를 골라 뜻을 찾고 나만의 예문을 만들어 보세요.','codex'),
 ('life.desk','life','책상 한 뼘','손이 닿는 작은 공간을 골라 물건을 제자리에 놓아보세요.','community'),
 ('life.plan','life','내일에게 보내는 메모','내일 해보고 싶은 일 하나와 첫걸음을 메모해 보세요.','community'),
 ('life.rest','life','잠깐의 쉼표','화면을 내려놓고 편안하게 쉬면서 주변을 천천히 둘러보세요.','community');
CREATE TABLE world.daily_cards (
  character_id uuid REFERENCES characters, day date, id uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
  template text NOT NULL REFERENCES daily_templates, minutes int NOT NULL CHECK(minutes IN (3,5,10,15)),
  done boolean NOT NULL DEFAULT false, feedback text CHECK(feedback IN ('easy','right','hard')),
  journal uuid UNIQUE REFERENCES journals, PRIMARY KEY(character_id,day),
  CHECK(done = (journal IS NOT NULL))
);
CREATE TABLE world.daily_invites (
  code uuid PRIMARY KEY DEFAULT gen_random_uuid(), sender uuid NOT NULL UNIQUE REFERENCES characters,
  expires timestamptz NOT NULL DEFAULT now()+interval '1 day'
);
CREATE TABLE world.daily_friends (
  a uuid REFERENCES characters, b uuid REFERENCES characters, PRIMARY KEY(a,b), CHECK(a<b)
);
CREATE INDEX daily_friends_by_b ON daily_friends(b);
ALTER TABLE daily_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE daily_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE daily_cards ENABLE ROW LEVEL SECURITY;
ALTER TABLE daily_invites ENABLE ROW LEVEL SECURITY;
ALTER TABLE daily_friends ENABLE ROW LEVEL SECURITY;

CREATE FUNCTION public.daily_companion(op text, body jsonb DEFAULT '{}') RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path FROM CURRENT AS $$
DECLARE
 c characters; today date := (statement_timestamp() AT TIME ZONE 'Asia/Seoul')::date;
 monday date; card daily_cards; tpl daily_templates; nick text; v_goal text; mins int; prior daily_cards;
 chosen text; code uuid; inviter uuid; issuer uuid; j uuid; points bigint; standings jsonb;
BEGIN
 SELECT * INTO STRICT c FROM characters WHERE owner_id=auth.uid() FOR NO KEY UPDATE;
 IF jsonb_typeof(body) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'invalid_request'; END IF;
 monday := today-(extract(isodow FROM today)::int-1);
 SELECT * INTO card FROM daily_cards WHERE character_id=c.id AND day=today;
 IF op='state' AND card.id IS NULL THEN
   SELECT preferred_goal,budget INTO v_goal,mins FROM daily_profiles WHERE character_id=c.id;
   IF v_goal IS NOT NULL THEN op:='assign'; body:=jsonb_build_object('goal',v_goal,'minutes',mins); END IF;
 END IF;
 IF op='profile' THEN
   nick := trim(body->>'nickname');
   IF nick IS NULL OR char_length(nick) NOT BETWEEN 1 AND 16 THEN RAISE EXCEPTION 'invalid_name'; END IF;
   INSERT INTO daily_profiles(character_id,nickname) VALUES(c.id,nick) ON CONFLICT(character_id) DO UPDATE SET nickname=excluded.nickname;
 ELSIF op IN ('assign','preferences') THEN
   v_goal := body->>'goal';
   IF v_goal IS NULL OR v_goal NOT IN ('walk','learn','life') OR coalesce(body->>'minutes','') NOT IN ('3','5','10','15')
     THEN RAISE EXCEPTION 'invalid_request'; END IF;
   IF card.id IS NULL OR op='preferences' THEN
     mins := (body->>'minutes')::int;
     UPDATE daily_profiles SET preferred_goal=v_goal,budget=mins WHERE character_id=c.id;
     IF NOT FOUND THEN RAISE EXCEPTION 'name_required'; END IF;
   END IF;
   IF card.id IS NULL THEN
     SELECT d.* INTO prior FROM daily_cards d JOIN daily_templates t ON t.key=d.template
       WHERE d.character_id=c.id AND t.goal=v_goal AND d.day<today ORDER BY d.day DESC LIMIT 1;
     IF prior.feedback='hard' OR prior.done=false THEN
       mins := least(mins,CASE prior.minutes WHEN 15 THEN 10 WHEN 10 THEN 5 ELSE 3 END);
     END IF;
     -- Upper confidence bound on the player's own completion/feedback history.
     -- New activities are explored first; the learned score guides later choices.
     SELECT t.key INTO STRICT chosen FROM daily_templates t LEFT JOIN daily_cards h
       ON h.template=t.key AND h.character_id=c.id AND h.day<today
       WHERE t.goal=v_goal GROUP BY t.key
       ORDER BY (count(h.id)=0) DESC,
         coalesce(avg(CASE WHEN h.done AND h.feedback='right' THEN 1.0 WHEN h.done THEN 0.7 ELSE 0 END),0)
         + sqrt(2*ln(2+(SELECT count(*) FROM daily_cards WHERE character_id=c.id))/greatest(1,count(h.id))) DESC,
         md5(t.key||today::text||c.id::text) LIMIT 1;
     INSERT INTO daily_cards(character_id,day,template,minutes) VALUES(c.id,today,chosen,mins) RETURNING * INTO card;
   END IF;
 ELSIF op='complete' THEN
   IF card.id IS NULL OR card.id::text IS DISTINCT FROM body->>'id' THEN RAISE EXCEPTION 'stale_card'; END IF;
   IF NOT card.done THEN
     IF coalesce(body->>'feedback','') NOT IN ('easy','right','hard') THEN RAISE EXCEPTION 'invalid_request'; END IF;
     SELECT * INTO STRICT tpl FROM daily_templates WHERE key=card.template;
     SELECT id INTO STRICT issuer FROM accounts WHERE purpose='issuance';
     INSERT INTO journals(kind) VALUES('transfer') RETURNING id INTO j;
     PERFORM move_asset(j,'ITEM_WOOD',issuer,c.wallet,1);
     IF (SELECT count(*) FROM daily_cards WHERE character_id=c.id AND day BETWEEN monday AND today AND done)=2 THEN
       PERFORM move_asset(j,'ITEM_BREAD',issuer,c.wallet,1);
     END IF;
     INSERT INTO character_skills(character_id,skill,xp) VALUES(c.id,tpl.skill,20)
       ON CONFLICT(character_id,skill) DO UPDATE SET xp=character_skills.xp+20;
     UPDATE daily_cards SET done=true,feedback=body->>'feedback',journal=j WHERE id=card.id RETURNING * INTO card;
   END IF;
 ELSIF op='invite' THEN
   IF NOT EXISTS(SELECT FROM daily_profiles WHERE character_id=c.id) THEN RAISE EXCEPTION 'name_required'; END IF;
   INSERT INTO daily_invites(sender) VALUES(c.id) ON CONFLICT(sender)
     DO UPDATE SET code=gen_random_uuid(),expires=now()+interval '1 day' RETURNING daily_invites.code INTO code;
   RETURN jsonb_build_object('code',code);
 ELSIF op='join' THEN
   DELETE FROM daily_invites i WHERE i.code::text=body->>'code' AND i.expires>now() RETURNING sender INTO inviter;
   IF inviter IS NULL THEN RAISE EXCEPTION 'invalid_invite'; END IF;
   IF inviter=c.id THEN RAISE EXCEPTION 'own_invite'; END IF;
   INSERT INTO daily_friends VALUES(least(inviter,c.id),greatest(inviter,c.id)) ON CONFLICT DO NOTHING;
 ELSIF op IS DISTINCT FROM 'state' THEN RAISE EXCEPTION 'invalid_request';
 END IF;
 SELECT nickname INTO nick FROM daily_profiles WHERE character_id=c.id;
 SELECT coalesce(sum(xp),0) INTO points FROM character_skills WHERE character_id=c.id;
 SELECT jsonb_agg(to_jsonb(r) ORDER BY r.rank,r.mine DESC,r.name) INTO standings FROM (
   SELECT coalesce(p.nickname,'마을 주민') AS name, ids.id=c.id AS mine, count(d.id)::int AS days,
          dense_rank() OVER (ORDER BY count(d.id) DESC) AS rank
   FROM (SELECT c.id UNION ALL SELECT b FROM daily_friends WHERE a=c.id UNION ALL SELECT a FROM daily_friends WHERE b=c.id) ids
   LEFT JOIN daily_profiles p ON p.character_id=ids.id
   LEFT JOIN daily_cards d ON d.character_id=ids.id AND d.day BETWEEN monday AND today AND d.done GROUP BY ids.id,p.nickname
 ) r;
 SELECT * INTO tpl FROM daily_templates WHERE key=card.template;
 RETURN jsonb_build_object('day',today,'week',monday,'nickname',nick,'xp',points,'level',1+points/100,
   'card',CASE WHEN card.id IS NOT NULL THEN jsonb_build_object('id',card.id,'title',tpl.title,'instruction',tpl.instruction,
      'goal',tpl.goal,'minutes',card.minutes,'done',card.done,'feedback',card.feedback) END,
   'preferences',(SELECT jsonb_build_object('goal',preferred_goal,'minutes',budget) FROM daily_profiles WHERE character_id=c.id),
   'board',standings,'total_days',(SELECT count(*) FROM daily_cards WHERE character_id=c.id AND done));
END $$;
REVOKE ALL ON FUNCTION public.daily_companion(text,jsonb) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.daily_companion(text,jsonb) TO authenticated;
COMMIT;
