import { readFileSync, renameSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";

function listen(server, port) {
  return new Promise((resolve, reject) => {
    function failed(error) {
      server.off("listening", ready);
      reject(error);
    }
    function ready() {
      server.off("error", failed);
      resolve(server.address().port);
    }
    server.once("error", failed);
    server.once("listening", ready);
    server.listen(port, "127.0.0.1");
  });
}

// Bind the actual HTTP listener before advertising or saving its origin.
export async function listenBrowser(server, portFile, preferred, alternate) {
  let previous;
  try {
    previous = Number(readFileSync(portFile, "utf8").trim());
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  const candidates = [preferred, alternate, 0];
  if (Number.isInteger(previous) && previous >= 1024 && previous <= 65535) {
    candidates.unshift(previous);
  }
  for (const port of new Set(candidates)) {
    let actual;
    try {
      actual = await listen(server, port);
    } catch (error) {
      if (error.code === "EADDRINUSE" && port !== 0) continue;
      throw error;
    }
    const temporary = portFile + "." + process.pid;
    writeFileSync(temporary, String(actual), { mode: 0o600 });
    renameSync(temporary, portFile);
    return actual;
  }
}

export async function selectPorts(preferred) {
  const held = [];
  const selected = {};
  const reserve = async (port) => {
    const server = createServer();
    const assigned = await listen(server, port);
    held.push(server);
    return assigned;
  };
  try {
    const occupied = [];
    for (const [name, port] of Object.entries(preferred)) {
      try {
        selected[name] = await reserve(port);
      } catch (error) {
        if (error.code !== "EADDRINUSE") throw error;
        occupied.push(name);
      }
    }
    // Reserve all free defaults before asking the OS for alternatives.
    for (const name of occupied) {
      selected[name] = await reserve(0);
      console.log(`로컬 포트 ${preferred[name]} 사용 중 → 내부 포트 ${selected[name]} 사용`);
    }
    return selected;
  } finally {
    await Promise.all(held.map(server => new Promise(resolve => server.close(resolve))));
  }
}
