import http from 'node:http';
import {listenBrowser} from './ports.mjs';
import {Readable} from 'node:stream';
import {readFileSync, writeFileSync} from 'node:fs';
import {randomBytes} from 'node:crypto';
import {settings,base,edge,gamePort} from './settings.mjs';
const apiKey=settings(false).env.SUPABASE_ANON_KEY;
const o2oPreview = process.env.VICA_O2O_PREVIEW === '1';
const qa = process.argv.includes('--qa');
let sessionName;
const account=qa ? settings(false).pair.maker : JSON.parse(readFileSync('.local/local06-account.json','utf8'));
const sessions=new Map();
const landing='<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>해든 마을 통합 체험판</title><main style="font:18px system-ui;max-width:28em;margin:12vh auto;padding:1.5em;color:#34291c"><h1>해든 마을 체험판</h1><p>전용 테스트 캐릭터로 입장합니다. 광장에서 소라나 도윤의 첫 이야기를 고르세요.</p><p>하단의 현실미션에서 산책 체크인을 체험하세요. 보상은 테스트 캐릭터에 적립되며 현실 쿠폰은 발급되지 않아요.</p><form method="post" action="/owner-enter"><button style="font:inherit;padding:.7em 1.3em;background:#236b48;color:white;border:none;border-radius:.6em">테스트 캐릭터로 입장</button></form><form method="post" action="/owner-enter?phone=1"><button style="font:inherit;margin-top:1em;padding:.6em">휴대폰 미션 연결</button></form></main></html>';
const allowedRead=/^\/v1\/(?:wallet|inventory|effects|quests|action-defs|wardrobe|homes\/directory|spaces\/[0-9a-f-]{36}(?:\/living|\/guestbook)?)$/;
const allowedWrite=/^\/v1\/actions$|^\/v1\/spaces\/[0-9a-f-]{36}\/living\/(?:rest|read|cook|theme(?:\/undo)?)$/;
const petWrite = /^\/v1\/pets\/(?:adopt|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/care)$/;
const questClaim = /^\/v1\/quests\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/claim$/;
const checkinPath = /^\/v1\/o2o-missions\/[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}\/checkin$/;
const previewActions=new Set(['craft.table','woodwork.chair','woodwork.bed','woodwork.bookshelf','woodwork.sofa',
  'woodwork.shell_chair','woodwork.carved_sofa','fish.cast','forest.forage','festival.contribute','errand.pickup','errand.deliver','bake.bread','cook.fish_stew','cook.mushroom_soup']);
let auth=null;
async function getToken() {
  if(auth && Date.now()<auth.until)return auth.token;
  const r=await fetch(base+'/auth/v1/token?grant_type=password',{method:'POST',headers:{apikey:apiKey,'Content-Type':'application/json'},body:JSON.stringify(account)});
  if(!r.ok)throw Error('local auth failed');
  const data=await r.json();
  auth={token:data.access_token,until:Date.now()+Math.max(1,data.expires_in-60)*1000};
  return auth.token;
}
function html(res,s){res.setHeader('Content-Type','text/html; charset=utf-8');res.end(s)}
function error(res,status){res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify({code:'preview_access',status}))}
const server = http.createServer(async(req,res)=>{
  try{
    res.setHeader('Cache-Control','private, no-store');res.setHeader('X-Content-Type-Options','nosniff');
    // SSH previews can forward this loopback service to a different local port.
    if (!/^(?:127\.0\.0\.1|localhost)(?::[0-9]{1,5})?$/.test(req.headers.host ?? '')) return error(res,403);
    const origin='http://'+req.headers.host;
    const url=new URL(req.url,origin), path=url.pathname;
    if(url.origin!==origin)return error(res,400);
    if(req.method==='POST' && req.headers.origin!==origin)return error(res,403);
    if(req.method==='GET' && path==='/' && !url.searchParams.has('play'))return html(res,landing);
    if(req.method==='POST' && path==='/owner-enter'){
      await getToken();
      for (const [sid,until] of sessions) if(until<Date.now())sessions.delete(sid);
      const sid=randomBytes(32).toString('hex');
      sessions.set(sid,Date.now()+8*3600000);
      res.setHeader('Set-Cookie',sessionName+'='+sid+'; HttpOnly; SameSite=Lax; Path=/; Max-Age=28800');
      if(url.searchParams.get('phone')==='1'){
        if(qa)return error(res,403);
        let link;
        try{link=readFileSync('../../phone-link','utf8')}catch{}
        if(!/^http:\/\/[0-9.]+:\d+\/#pair=\d+$/.test(link??''))return html(res,'<meta charset="utf-8"><p>폰 미션을 준비하고 있습니다. 잠시 후 다시 시도해 주세요.</p>');
        return html(res,`<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><main style="max-width:32rem;margin:15vh auto;font:18px system-ui"><h1>내 폰에 캐릭터 연결</h1><p>같은 Wi-Fi에 연결한 내 폰으로 이 일회용 링크를 보내세요.</p><a href="${link}">${link}</a><p>친구에게는 폰에서 ‘친구 초대’를 눌러 별도 링크를 보내세요.</p></main>`);
      }
      return html(res,`<!doctype html><meta charset="utf-8"><script>sessionStorage.setItem("reallife_world_auth_session_v1",JSON.stringify({accessToken:"local-preview",email:"마이홈 테스트 캐릭터"}));location.replace("/?play=1")</script>`);
    }
    const sid=(req.headers.cookie??'').match(new RegExp('(?:^|;\\s*)'+sessionName+'=([a-f0-9]{64})(?:;|$)'))?.[1];
    if(!(sessions.get(sid)>Date.now()))return path==='/'?html(res,landing):error(res,401);
    let dst,headers={},body;
    if(path.startsWith('/owner-api/')){
      const rest=path.slice('/owner-api'.length);
      const missionRoute = o2oPreview && ((req.method === 'GET' && rest === '/v1/o2o-missions') ||
        (req.method === 'POST' && checkinPath.test(rest)));
      if(!missionRoute && !((req.method==='GET' && allowedRead.test(rest))||(req.method==='POST' && (allowedWrite.test(rest) || petWrite.test(rest) || questClaim.test(rest)))))return error(res,404);
      dst=edge+rest+url.search;
      headers={Authorization:'Bearer '+await getToken(),apikey:apiKey,Accept:'application/json'};
      if(req.method==='POST'){
        const chunks=[];let size=0;
        for await(const c of req){size+=c.length;if(size>32768)return error(res,413);chunks.push(c)}
        body=Buffer.concat(chunks);
        if(rest==='/v1/actions') {
          let action;
          try { action=JSON.parse(body.toString('utf8'))?.action_key; } catch { return error(res,400); }
          if(!previewActions.has(action))return error(res,403);
        }
        headers['Content-Type']='application/json';headers['Idempotency-Key']=String(req.headers['idempotency-key']??'');
      }
    }else{
      if(req.method!=='GET')return error(res,405);
      dst=`http://127.0.0.1:${gamePort}`+url.pathname+url.search;
    }
    const up=await fetch(dst,{method:req.method,headers,body,redirect:'manual'});
    res.statusCode=up.status;
    for(const key of ['content-type','retry-after']) if(up.headers.has(key))res.setHeader(key,up.headers.get(key));
    if(up.body)Readable.fromWeb(up.body).on('error',()=>res.destroy()).pipe(res);else res.end();
  }catch{if(!res.headersSent)error(res,503);else res.end();}
});
const port = qa
  ? await listenBrowser(server, '../../qa-port', 46578, 46588)
  : await listenBrowser(server, '../../owner-port', 46570, 46580);
sessionName = (qa ? 'vica_qa44_qa_' : 'vica_qa44_owner_') + port;
const url = `http://127.0.0.1:${port}/`;
if (!qa) writeFileSync('../../owner-ready', url, {mode: 0o600});
console.log(`${qa ? '검수용 체험판' : '현실 미션 체험판'} 준비 완료 — ${url}`);
