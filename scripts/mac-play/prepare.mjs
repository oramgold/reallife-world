import { readFileSync, writeFileSync, copyFileSync } from "node:fs";
import { createServer } from "node:net";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
const [repo, revision] = process.argv.slice(2);
const launcher = "scripts/mac-play";
const local="backend/local/";
const nameFile="../compose-project";
if(!existsSync(nameFile))writeFileSync(nameFile,"vica-home-local06-"+randomBytes(6).toString("hex"),{flag:"wx",mode:0o600});
const project=readFileSync(nameFile,"utf8");
if(!/^vica-home-local06-[a-f0-9]{12}$/.test(project))throw Error("Invalid local instance");
const ports={54321:46272,54322:46273,54324:46274,54325:46275,54326:46276,54327:46277};
for(const p of [46270,46271,...Object.values(ports)])await new Promise((ok,fail)=>{
 const s=createServer();s.once("error",()=>fail(Error("이미 사용 중인 로컬 포트 "+p+" — 기존 프로그램은 그대로 두었습니다.")));s.listen(p,"127.0.0.1",()=>s.close(ok));
});
for(const file of ["dev.mjs","compose.yaml","settings.mjs"]){
 let value=execFileSync("git", ["-C", repo, "show", revision + ":" + local + file], {encoding:"utf8"});
 value=value.replace(/54321|54322|54324|54325|54326|54327/g,p=>String(ports[p])).replaceAll("reallife-local",project);
 if(file==="compose.yaml") value=value.replace("pg_isready -U","pg_isready -h 127.0.0.1 -U");
 if(file==="dev.mjs"){
   value=value.replace('import { readdirSync,','import { existsSync, readdirSync,').replace('while (!stopping) {','while (!stopping) {\n      if(existsSync("../.."+"/stop-request")) { finish(0); break; }');
   const start=value.indexOf('    writeFileSync(".local/players.json"');
   const end=value.indexOf('    // Vanilla PostgreSQL',start);
   if(start<0||end<start)throw Error("다른 버전의 소스입니다.");
   value=value.slice(0,start)+`    await import("./local06-seed.mjs");
    child(process.execPath, ["node_modules/next/dist/bin/next","start","-H","127.0.0.1","-p","46271"],{cwd:".."});
    await ready("Game", async()=> (await fetch("http://127.0.0.1:46271/")).ok);
    child(process.execPath, ["local/local06-web.mjs"], {});
`+value.slice(end);
 }
 writeFileSync(local+file,value);
}
for(const file of ["seed","web"])copyFileSync(join(launcher,file+".mjs"),local+"local06-"+file+".mjs");
