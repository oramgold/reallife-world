import { readFileSync, writeFileSync, copyFileSync } from "node:fs";
import { selectPorts } from "./ports.mjs";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
const [repo, revision] = process.argv.slice(2);
const launcher = "scripts/mac-play";
const local="backend/local/";
const nameFile="../compose-project";
if(!existsSync(nameFile))writeFileSync(nameFile,"vica-qa44-"+randomBytes(6).toString("hex"),{flag:"wx",mode:0o600});
const project=readFileSync(nameFile,"utf8");
if(!/^vica-qa44-[a-f0-9]{12}$/.test(project))throw Error("Invalid local instance");
const {gamePort, ...ports} = await selectPorts({
  gamePort: 46571, 54321: 46572, 54327: 46577,
});
for(const file of ["dev.mjs","compose.yaml","settings.mjs"]){
 let value=execFileSync("git", ["-C", repo, "show", revision + ":" + local + file], {encoding:"utf8"});
 value=value.replace(/54321|54327/g,p=>String(ports[p])).replaceAll("reallife-local",project);
 if(file==="settings.mjs") value += `\nexport const gamePort = ${gamePort};\n`;
 if(file==="compose.yaml") {
   // Docker Desktop can reserve published ports that a host-side listen probe cannot see.
   value=value.replace(/127\.0\.0\.1:543(?:22|24|25|26):/g, "127.0.0.1::")
     .replace("pg_isready -U","pg_isready -h 127.0.0.1 -U");
 }
 if(file==="dev.mjs"){
   value=value.replace('import { readdirSync,','import { existsSync, readdirSync,').replace('while (!stopping) {','while (!stopping) {\n      if(existsSync("../.."+"/stop-request")) { finish(0); break; }');
   const start=value.indexOf('    writeFileSync(".local/players.json"');
   const end=value.indexOf('    // Vanilla PostgreSQL',start);
   if(start<0||end<start)throw Error("다른 버전의 소스입니다.");
   value=value.slice(0,start)+`    const {seedHome} = await import("./local06-seed.mjs");
    const owner = await seedHome(db, env);
    child(process.execPath, ["node_modules/next/dist/bin/next","start","-H","127.0.0.1","-p","${gamePort}"],{cwd:".."});
    await ready("Game", async()=> (await fetch("http://127.0.0.1:${gamePort}/")).ok);
    child(process.execPath, ["local/local06-web.mjs"], {});
    const {launchPhone} = await import("./phone/start.mjs");
    await launchPhone(env,owner);
    if (process.env.VICA_O2O_QA === "1") child(process.execPath, ["local/local06-web.mjs","--qa"], {});
`+value.slice(end);
 }
 writeFileSync(local+file,value);
}
for(const file of ["seed","web"])copyFileSync(join(launcher,file+".mjs"),local+"local06-"+file+".mjs");
copyFileSync(join(launcher,"ports.mjs"),local+"ports.mjs");
