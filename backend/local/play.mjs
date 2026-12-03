import { randomUUID } from "node:crypto";
import { readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { createInterface } from "node:readline/promises";
import { setTimeout as delay } from "node:timers/promises";
import { edge, login } from "./settings.mjs";

export async function play(pair, env) {
  const maker = await login(pair.maker, env);
  const auth = { apikey: env.SUPABASE_ANON_KEY, Authorization: "Bearer " + maker.access_token };
  async function api(path, body, headers = {}, key = randomUUID()) {
    const res = await fetch(edge + "/v1/" + path, {
      method: body ? "POST" : "GET",
      headers: { ...auth, "Content-Type": "application/json", "Idempotency-Key": key, ...headers },
      body: JSON.stringify(body),
    });
    const value = await res.json();
    if (!res.ok) {
      throw Object.assign(Error(path + " (" + res.status + ") " + value.code), { status: res.status });
    }
    return value;
  }
  async function orderStep(id, step, path, body) {
    // Reuse a command key across network timeouts and console restarts. A definitive
    // rejection (for example missing wood) needs a fresh attempt after correction.
    const file = ".local/" + id + "-" + step + ".key";
    try {
      writeFileSync(file, randomUUID(), { flag: "wx", mode: 0o600 });
    } catch (error) {
      if (error.code !== "EEXIST") throw error;
    }
    const key = readFileSync(file, "utf8");
    try {
      return await api(path, body, {}, key);
    } catch (error) {
      if (error.status >= 400 && error.status < 500 && error.status !== 429) {
        try {
          if (readFileSync(file, "utf8") === key) unlinkSync(file);
        } catch (ioError) {
          if (ioError.code !== "ENOENT") throw ioError;
        }
      }
      throw error;
    }
  }
  if (process.stdout.isTTY) {
    for (const [role, account] of Object.entries(pair)) {
      console.log(role === "maker" ? "제작자" : "의뢰자", account.email, account.password);
    }
  }
  const terminal = createInterface({ input: process.stdin, output: process.stdout });
  console.log(
    "제작자 보조 명령: burger (식사), deliver <의뢰 ID> (제작·납품), coupon (교환), status <교환 ID>, quit",
  );
  try {
    for (;;) {
      const [command, id] = (await terminal.question("> ")).trim().split(/\s+/);
      try {
        if (command === "quit") break;
        if (command === "burger") {
          const meal = await api("internal/simulated-claims", {
            user_id: maker.user_id,
            merchant_id: "local-burger",
            transaction_id: randomUUID(),
            purchased_at: new Date().toISOString(),
          }, { "X-Service-Key": env.SIMULATOR_SERVICE_KEY });
          console.log(meal.awarded);
        } else if (command === "deliver") {
          const orders = (await api("orders?status=accepted&mine=true")).items.filter((o) =>
            o.note === "LOCAL-E2E"
          );
          const order = id ? await api("orders/" + id) : orders.length === 1 ? orders[0] : null;
          if (!order) {
            console.log("수락한 테스트 의뢰 ID를 선택하세요.", orders.map((o) => o.id));
            continue;
          }
          const run = await orderStep(order.id, "craft", "actions", {
            action_key: "craft.table",
            space_id: "00000000-0000-4000-8000-000000000103",
            order_id: order.id,
          });
          console.log(
            (await orderStep(order.id, "deliver", "orders/" + order.id + "/deliver", {
              action_run_id: run.id,
            })).settlement,
          );
        } else if (command === "coupon") {
          const offers = await api("coupon-offers");
          const offer = offers.items.find((o) => o.available_now > 0);
          if (!offer) {
            console.log("교환 가능한 쿠폰이 없습니다. 잔액과 재고를 확인하세요.");
            continue;
          }
          const r = await api("redemptions", { offer_id: offer.id, price_version: offer.price_version });
          console.log("교환 ID", r.id);
          for (let i = 0; i < 10; i++) {
            const result = await api("redemptions/" + r.id);
            if (result.code) {
              console.log(result.code);
              break;
            }
            await delay(500);
          }
        } else if (command === "status" && id) console.log(await api("redemptions/" + id));
        else console.log("burger / deliver [의뢰 ID] / coupon / status <교환 ID> / quit");
      } catch (error) {
        console.error(error.message);
      }
    }
  } finally {
    terminal.close();
  }
}
