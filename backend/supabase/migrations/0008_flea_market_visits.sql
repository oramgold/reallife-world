BEGIN;
SET LOCAL search_path = pg_catalog,world,economy,pg_temp;

CREATE TABLE world.market_listings (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    seller_character_id uuid NOT NULL REFERENCES characters,
    space_id uuid NOT NULL REFERENCES spaces,
    item_asset text NOT NULL REFERENCES assets,
    item_quantity int NOT NULL CHECK (item_quantity > 0),
    price_coins int NOT NULL CHECK (price_coins > 0),
    fee_bps int NOT NULL DEFAULT 1000 CHECK (fee_bps BETWEEN 0 AND 9999),
    status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','sold','cancelled')),
    note text CHECK (char_length(note) <= 80),
    escrow_account_id uuid NOT NULL UNIQUE REFERENCES accounts,
    deposit_journal_id uuid NOT NULL UNIQUE REFERENCES journals,
    settlement_journal_id uuid UNIQUE REFERENCES journals,
    created_at timestamptz NOT NULL DEFAULT now(),
    CHECK ((status = 'sold') = (settlement_journal_id IS NOT NULL))
);
CREATE INDEX market_listings_space_time ON market_listings(space_id, created_at DESC);
CREATE INDEX seller_active_listings ON market_listings(seller_character_id,item_asset) WHERE status='active';

CREATE TABLE world.space_guestbook (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    space_id uuid NOT NULL REFERENCES spaces,
    author_character_id uuid NOT NULL REFERENCES characters,
    message text NOT NULL CHECK (char_length(trim(message)) BETWEEN 1 AND 140),
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX guestbook_space_time ON space_guestbook(space_id,created_at DESC);

-- Public character labels until the world has player-selected display names.
CREATE FUNCTION world.resident_name(character_id uuid) RETURNS text LANGUAGE sql IMMUTABLE STRICT AS $$
    SELECT '마을 주민 ' || left(character_id::text,8)
$$;
CREATE FUNCTION world.listing_json(l market_listings) RETURNS jsonb LANGUAGE sql STABLE SET search_path FROM CURRENT AS $$
    SELECT jsonb_strip_nulls(jsonb_build_object('id',l.id,'seller_character_id',l.seller_character_id,
        'seller_name',resident_name(l.seller_character_id),'space_id',l.space_id,
        'item',jsonb_build_object('asset',l.item_asset,'quantity',l.item_quantity),
        'price',jsonb_build_object('asset','COIN','quantity',l.price_coins),'fee_bps',l.fee_bps,
        'status',l.status,'note',l.note,'created_at',l.created_at))
$$;
CREATE FUNCTION world.guestbook_json(g space_guestbook) RETURNS jsonb LANGUAGE sql STABLE SET search_path FROM CURRENT AS $$
    SELECT jsonb_build_object('id',g.id,'space_id',g.space_id,'author_character_id',g.author_character_id,
        'author_name',resident_name(g.author_character_id),'message',g.message,'created_at',g.created_at)
$$;

CREATE FUNCTION world.create_listing(c characters,b jsonb) RETURNS jsonb LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
DECLARE l market_listings; escrow uuid; j uuid; s uuid; item text; qty int; price int;
BEGIN
    IF b - ARRAY['space_id','item','price','note'] <> '{}' OR NOT b ?& ARRAY['space_id','item','price']
        OR jsonb_typeof(b->'space_id') <> 'string'
        OR jsonb_typeof(b->'item') <> 'object' OR jsonb_typeof(b->'price') <> 'object'
        OR (b ? 'note' AND (jsonb_typeof(b->'note') <> 'string' OR length(b->>'note') > 80))
    THEN RAISE EXCEPTION 'invalid_request'; END IF;
    IF NOT (b->'item') ?& ARRAY['asset','quantity'] OR NOT (b->'price') ?& ARRAY['asset','quantity']
        OR (b->'item') - ARRAY['asset','quantity'] <> '{}' OR (b->'price') - ARRAY['asset','quantity'] <> '{}'
        OR jsonb_typeof(b#>'{item,asset}') <> 'string' OR (b#>>'{price,asset}') IS DISTINCT FROM 'COIN'
        OR jsonb_typeof(b#>'{item,quantity}') <> 'number' OR jsonb_typeof(b#>'{price,quantity}') <> 'number'
        OR (b#>>'{item,quantity}') !~ '^[1-9][0-9]*$' OR (b#>>'{price,quantity}') !~ '^[1-9][0-9]*$'
    THEN RAISE EXCEPTION 'invalid_request'; END IF;
    s:=(b->>'space_id')::uuid; item:=b#>>'{item,asset}'; qty:=(b#>>'{item,quantity}')::int; price:=(b#>>'{price,quantity}')::int;
    IF NOT EXISTS (SELECT FROM spaces WHERE id=s AND zone='stall' AND permitted(c,s,'act'))
        THEN RAISE EXCEPTION 'not_permitted'; END IF;
    IF NOT EXISTS (SELECT FROM assets WHERE code=item AND kind='item') THEN RAISE EXCEPTION 'invalid_asset'; END IF;

    INSERT INTO accounts(purpose) VALUES ('escrow') RETURNING id INTO escrow;
    INSERT INTO journals(kind) VALUES ('escrow') RETURNING id INTO j;
    PERFORM move_asset(j,item,c.wallet,escrow,qty);
    INSERT INTO market_listings(seller_character_id,space_id,item_asset,item_quantity,price_coins,note,escrow_account_id,deposit_journal_id)
        VALUES(c.id,s,item,qty,price,nullif(trim(b->>'note'),''),escrow,j) RETURNING * INTO l;
    RETURN listing_json(l);
END $$;

CREATE FUNCTION world.close_listing(c characters,target uuid,buy boolean) RETURNS jsonb LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
DECLARE l market_listings; seller uuid; sink uuid; j uuid; fee int; payout int;
    eligible_paid bigint; eligible_fee bigint; ordinary_fee bigint;
BEGIN
    SELECT * INTO l FROM market_listings WHERE id=target FOR UPDATE;
    IF NOT FOUND OR NOT permitted(c,l.space_id,'enter') THEN RAISE EXCEPTION 'not_found'; END IF;
    IF NOT buy AND l.seller_character_id<>c.id THEN RAISE EXCEPTION 'not_permitted'; END IF;
    IF l.status<>'active' THEN RAISE EXCEPTION 'listing_not_active'; END IF;
    IF NOT buy THEN
        INSERT INTO journals(kind,reverses) VALUES ('reversal',l.deposit_journal_id) RETURNING id INTO j;
        PERFORM move_asset(j,l.item_asset,l.escrow_account_id,c.wallet,l.item_quantity);
        UPDATE market_listings SET status='cancelled' WHERE id=l.id RETURNING * INTO l;
        RETURN listing_json(l);
    END IF;
    IF l.seller_character_id=c.id THEN RAISE EXCEPTION 'cannot_buy_own_listing'; END IF;

    SELECT wallet INTO STRICT seller FROM characters WHERE id=l.seller_character_id;
    SELECT id INTO STRICT sink FROM accounts WHERE purpose='sink';
    -- Acquiring both wallets in a stable order also serializes reciprocal purchases.
    PERFORM id FROM accounts WHERE id IN (c.wallet,seller,l.escrow_account_id) ORDER BY id FOR UPDATE;
    fee:=l.price_coins::bigint*l.fee_bps/10000;
    payout:=l.price_coins-fee;
    SELECT greatest(0,l.price_coins-coalesce(sum(remaining),0)) INTO eligible_paid
        FROM wallet_lots WHERE account_id=c.wallet AND asset='COIN' AND NOT redeemable;
    eligible_fee:=eligible_paid - eligible_paid*payout/l.price_coins;
    ordinary_fee:=fee-eligible_fee;

    -- The allocator spends ordinary lots first. Sandwich the payout between
    -- the two fee legs so its actual eligible debit is floor(eligible_paid*payout/price).
    INSERT INTO journals(kind) VALUES ('settlement') RETURNING id INTO j;
    IF ordinary_fee>0 THEN PERFORM move_asset(j,'COIN',c.wallet,sink,ordinary_fee); END IF;
    PERFORM move_asset(j,'COIN',c.wallet,seller,payout);
    -- Inherit eligibility only on newly credited seller lots with a matching
    -- eligible debit in this journal. Each lot keeps its original source_transfer.
    UPDATE wallet_lots credit SET redeemable=true FROM lot_movements m
        JOIN ledger_transfers t ON t.id=m.transfer_id JOIN wallet_lots debit ON debit.id=m.debit_lot
        WHERE credit.id=m.credit_lot AND debit.redeemable AND t.journal_id=j
          AND t.from_account=c.wallet AND t.to_account=seller AND t.asset='COIN';
    IF eligible_fee>0 THEN PERFORM move_asset(j,'COIN',c.wallet,sink,eligible_fee); END IF;
    PERFORM move_asset(j,l.item_asset,l.escrow_account_id,c.wallet,l.item_quantity);
    UPDATE market_listings SET status='sold',settlement_journal_id=j WHERE id=l.id RETURNING * INTO l;
    RETURN jsonb_build_object('listing',listing_json(l),'settlement',jsonb_build_object('journal_id',j,
        'seller_payout',jsonb_build_object('asset','COIN','quantity',payout),
        'fee',jsonb_build_object('asset','COIN','quantity',fee),
        'item_received',jsonb_build_object('asset',l.item_asset,'quantity',l.item_quantity)));
END $$;

CREATE FUNCTION public.market_command(op text,target uuid,body jsonb,request_key uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path FROM CURRENT AS $$
DECLARE c characters; receipt command_receipts; payload jsonb:=jsonb_build_array(target,body);
    result jsonb; fault text; msg text; entry space_guestbook;
BEGIN
    SELECT * INTO c FROM characters WHERE owner_id=auth.uid();
    IF NOT FOUND THEN RAISE EXCEPTION 'unauthorized'; END IF;
    IF request_key IS NULL OR op IS NULL OR op NOT IN ('createListing','buyListing','cancelListing','writeGuestbook')
        OR (op='createListing')<>(target IS NULL) OR jsonb_typeof(body) IS DISTINCT FROM 'object'
        OR (op IN ('buyListing','cancelListing') AND body<>'{}') THEN RAISE EXCEPTION 'invalid_request'; END IF;
    PERFORM pg_advisory_xact_lock(hashtextextended(c.id::text||op||request_key::text,1));
    SELECT * INTO receipt FROM command_receipts WHERE actor=c.id AND command=op AND key=request_key;
    IF FOUND THEN
        IF receipt.request<>payload THEN RAISE EXCEPTION 'request_payload_conflict'; END IF;
        RETURN jsonb_build_object('replay',true,'data',receipt.result,'failure',receipt.failure);
    END IF;
    BEGIN
        CASE op
            WHEN 'createListing' THEN result:=create_listing(c,body);
            WHEN 'buyListing','cancelListing' THEN result:=close_listing(c,target,op='buyListing');
            WHEN 'writeGuestbook' THEN
                IF NOT EXISTS (SELECT FROM spaces WHERE id=target AND town_id=c.town_id AND home_character_id IS NOT NULL)
                    THEN RAISE EXCEPTION 'not_found'; END IF;
                msg:=regexp_replace(body->>'message','^[[:space:]]+|[[:space:]]+$','','g');
                IF body-'message'<>'{}' OR jsonb_typeof(body->'message') IS DISTINCT FROM 'string'
                    OR length(msg) NOT BETWEEN 1 AND 140 THEN RAISE EXCEPTION 'invalid_request'; END IF;
                INSERT INTO space_guestbook(space_id,author_character_id,message) VALUES(target,c.id,msg) RETURNING * INTO entry;
                result:=guestbook_json(entry);
        END CASE;
    EXCEPTION WHEN raise_exception THEN
        IF SQLERRM NOT IN ('not_found','not_permitted','invalid_asset','invalid_request','insufficient_balance',
                           'cannot_buy_own_listing','listing_not_active') THEN RAISE; END IF;
        fault:=SQLERRM;
    END;
    INSERT INTO command_receipts VALUES(c.id,op,request_key,payload,coalesce(result,'null'::jsonb),fault);
    RETURN jsonb_build_object('replay',false,'data',result,'failure',fault);
END $$;

-- A directory visit opens the town's read-only house tour. It never adds a
-- space_grant (which would also affect action and gathering authorization).
CREATE TABLE world.directory_visitors (
    character_id uuid REFERENCES characters,
    town_id uuid REFERENCES towns,
    PRIMARY KEY (character_id,town_id)
);
CREATE FUNCTION public.market_read(op text,target uuid,params jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path FROM CURRENT AS $$
DECLARE c characters; items jsonb;
BEGIN
    SELECT * INTO c FROM characters WHERE owner_id=auth.uid();
    IF NOT FOUND THEN RAISE EXCEPTION 'unauthorized'; END IF;
    IF jsonb_typeof(params) IS DISTINCT FROM 'object' OR (op IN ('listGuestbook','visitHome'))<>(target IS NOT NULL)
        OR (op<>'listListings' AND params<>'{}') THEN RAISE EXCEPTION 'invalid_request'; END IF;
    CASE op
        WHEN 'listListings' THEN
            IF params-'status'<>'{}' OR (params ? 'status' AND
                (params->>'status' IS NULL OR params->>'status' NOT IN ('active','sold','cancelled')))
                THEN RAISE EXCEPTION 'invalid_request'; END IF;
            SELECT jsonb_agg(listing_json(l) ORDER BY l.created_at DESC,l.id) INTO items FROM market_listings l
                WHERE permitted(c,l.space_id,'enter') AND (NOT params ? 'status' OR l.status=params->>'status');
        WHEN 'visitHome' THEN
            SELECT jsonb_build_object('id',s.id,'town_id',s.town_id,'name',s.name,'kind',s.kind,
                'permissions',jsonb_build_array('enter'),'placements',(SELECT coalesce(jsonb_agg(placement_json(p)
                ORDER BY p.id),'[]') FROM placements p WHERE p.space_id=s.id)) INTO items
                FROM spaces s JOIN directory_visitors v ON v.town_id=s.town_id AND v.character_id=c.id
                WHERE s.id=target AND s.town_id=c.town_id AND s.home_character_id IS NOT NULL;
            IF NOT FOUND THEN RAISE EXCEPTION 'not_found'; END IF;
            RETURN items;
        WHEN 'listHomeDirectory' THEN
            INSERT INTO directory_visitors VALUES(c.id,c.town_id) ON CONFLICT DO NOTHING;
            SELECT jsonb_agg(jsonb_build_object('space_id',s.id,'owner_character_id',s.home_character_id,
                'owner_name',resident_name(s.home_character_id),'title',resident_name(s.home_character_id)||'의 마이홈',
                'tier',s.home_tier,'width',s.tile_width,'height',s.tile_height,'is_mine',s.home_character_id=c.id,
                'furniture_count',(SELECT count(*) FROM placements p WHERE p.space_id=s.id),
                'guestbook_count',(SELECT count(*) FROM space_guestbook g WHERE g.space_id=s.id))
                ORDER BY (s.home_character_id=c.id) DESC,s.id) INTO items FROM spaces s
                WHERE s.town_id=c.town_id AND s.home_character_id IS NOT NULL;
        WHEN 'listGuestbook' THEN
            IF NOT EXISTS (SELECT FROM spaces WHERE id=target AND town_id=c.town_id AND home_character_id IS NOT NULL)
                THEN RAISE EXCEPTION 'not_found'; END IF;
            SELECT jsonb_agg(guestbook_json(g) ORDER BY g.created_at DESC,g.id) INTO items
                FROM space_guestbook g WHERE g.space_id=target;
        ELSE RAISE EXCEPTION 'invalid_request';
    END CASE;
    RETURN jsonb_build_object('items',coalesce(items,'[]'));
END $$;

-- Keep order deposits and reserved coupons in the existing wallet projection.
ALTER FUNCTION world.balances(characters) RENAME TO balances_before_market;
CREATE FUNCTION world.balances(c characters) RETURNS TABLE(asset text,kind text,total numeric,redeemable numeric,escrowed numeric)
LANGUAGE sql STABLE SET search_path FROM CURRENT AS $$
    SELECT b.asset,b.kind,b.total,b.redeemable,b.escrowed+coalesce((
        SELECT sum(l.item_quantity) FROM market_listings l
        WHERE l.seller_character_id=c.id AND l.status='active' AND l.item_asset=b.asset),0)
    FROM balances_before_market(c) b
$$;
REVOKE ALL ON FUNCTION world.balances(characters) FROM PUBLIC,anon,authenticated,service_role;

ALTER TABLE market_listings ENABLE ROW LEVEL SECURITY;
ALTER TABLE directory_visitors ENABLE ROW LEVEL SECURITY;
ALTER TABLE space_guestbook ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON market_listings,space_guestbook,directory_visitors FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION resident_name(uuid),listing_json(market_listings),guestbook_json(space_guestbook),
    create_listing(characters,jsonb),close_listing(characters,uuid,boolean),
    public.market_command(text,uuid,jsonb,uuid),public.market_read(text,uuid,jsonb)
    FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.market_command(text,uuid,jsonb,uuid),public.market_read(text,uuid,jsonb) TO authenticated;
COMMIT;
