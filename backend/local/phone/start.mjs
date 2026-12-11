import pg from "pg";
import { createHmac } from "node:crypto";
import { writeFileSync } from "node:fs";
import { login } from "../settings.mjs";
import { startPhone } from "./server.mjs";
export async function launchPhone(env, owner) {
  const pool = new pg.Pool({ connectionString: env.TEST_DATABASE_URL });
  try {
    const phone = await startPhone({
      pool,
      owner,
      async createGuest(code) {
        const password = createHmac("sha256", env.LOCAL_JWT_SECRET).update(
          "phone-guest:" + code,
        ).digest("hex");
        const account = await login({
          email: "daily-" + code + "@example.test",
          password,
        }, env);
        return account.user_id;
      },
    });
    const link = phone.origin + "/#pair=" + phone.pairing;
    writeFileSync("../../phone-link", link, { mode: 0o600 });
    console.log("폰 미션 · 같은 Wi-Fi에서 여세요 — " + phone.origin + "/");
    console.log("내 캐릭터 연결 코드 (1회용) — " + phone.pairing);
  } catch (error) {
    console.error(
      "폰 미션 서버를 시작하지 못했습니다.",
      error.code ?? error.name,
    );
    await pool.end();
  }
}
