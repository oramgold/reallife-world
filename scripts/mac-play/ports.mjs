import { createServer } from "node:net";

function listen(server, port) {
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", () => {
      server.removeListener("error", reject);
      resolve(server.address().port);
    });
  });
}

// Keep the browser origin stable for localStorage. Internal services can move.
export async function selectPorts(browserPort, preferred) {
  const held = [];
  const selected = {};
  const reserve = async (port) => {
    const server = createServer();
    const assigned = await listen(server, port);
    held.push(server);
    return assigned;
  };
  try {
    try {
      await reserve(browserPort);
    } catch (error) {
      if (error.code !== "EADDRINUSE") throw error;
      throw new Error(`브라우저 포트 ${browserPort}가 사용 중입니다. 실행 중인 체험판 주소를 확인하세요: http://127.0.0.1:${browserPort}/`);
    }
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
