import { randomBytes } from "node:crypto";
import { writeFileSync, readFileSync, existsSync } from "node:fs";
import pg from "pg";
import { login, settings } from "./settings.mjs";
const {env}=settings(false);
const path=".local/local06-account.json";
if (!existsSync(path)) writeFileSync(path,JSON.stringify({email:"myhome-local06@example.test",password:randomBytes(32).toString("hex")}),{mode:0o600,flag:"wx"});
const account=await login(JSON.parse(readFileSync(path,"utf8")),env);
const db=new pg.Client({connectionString:env.TEST_DATABASE_URL});
await db.connect();
try {
  await db.query("begin");
  const {rows:[c]}=await db.query("select wallet from world.characters where owner_id=$1 for update",[account.user_id]);
  const {rowCount}=await db.query("select 1 from economy.ledger_transfers where to_account=$1 and asset='ITEM_FISH' limit 1",[c.wallet]);
  if (!rowCount) await db.query(`with j as (insert into economy.journals(kind) values('transfer') returning id)
    insert into economy.ledger_transfers(journal_id,asset,from_account,to_account,quantity)
    select j.id,v.asset,a.id,$1,v.qty from j, economy.accounts a, (values('ITEM_FISH',5),('ITEM_CARROT',10)) v(asset,qty) where a.purpose='issuance'`,[c.wallet]);
  // Grant the minigame starter materials once, including on older local installs.
  await db.query(`with missing as (
      select asset, qty from (values ('ITEM_WOOD',12),('ITEM_FLOUR',6)) v(asset,qty)
      where not exists (select 1 from economy.ledger_transfers t where t.asset=v.asset and t.to_account=$1)
    ), j as (
      insert into economy.journals(kind) select 'transfer' where exists(select 1 from missing) returning id
    ) insert into economy.ledger_transfers(journal_id,asset,from_account,to_account,quantity)
      select j.id,m.asset,a.id,$1,m.qty from j,missing m,economy.accounts a where a.purpose='issuance'`,[c.wallet]);
  await db.query("commit"); console.log("마이홈 전용 테스트 캐릭터 준비 완료");
} finally {await db.end();}
