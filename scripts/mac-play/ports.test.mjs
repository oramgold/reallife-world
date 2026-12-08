import assert from "node:assert/strict";
import http from "node:http";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { listenBrowser } from "./ports.mjs";

async function bind(port = 0) {
  const server = http.createServer((_, response) => response.end("original listener"));
  await new Promise((resolve, reject) => server.once("error", reject).listen(port, "127.0.0.1", resolve));
  return server;
}
async function close(server) {
  if (server.listening) await new Promise(resolve => server.close(resolve));
}

test("busy preferred and alternate ports keep serving while play remembers its real address", async t => {
  const directory = await mkdtemp(join(tmpdir(), "play-port-"));
  const file = join(directory, "owner-port");
  const original = await bind();
  const alternate = await bind();
  const preferred = original.address().port;
  const backup = alternate.address().port;
  const play = http.createServer((_, response) => response.end("play"));
  t.after(async () => {
    await Promise.all([play, original, alternate].map(close));
    await rm(directory, {recursive: true});
  });
  const port = await listenBrowser(play, file, preferred, backup);
  const body = async port => (await fetch(`http://127.0.0.1:${port}/`)).text();
  assert.equal(await body(preferred), "original listener");
  assert.equal(await body(backup), "original listener");
  assert.equal(await body(port), "play");
  assert.equal(await readFile(file, "utf8"), String(port));
  await Promise.all([play, original, alternate].map(close));
  assert.equal(await listenBrowser(play, file, preferred, backup), port);
  await close(play);
  const other = await bind(port);
  t.after(() => close(other));
  assert.equal(await listenBrowser(play, file, preferred, backup), preferred);
});
