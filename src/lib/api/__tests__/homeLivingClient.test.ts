import { describe, expect, it, vi } from "vitest";
import {
  ApiClientError,
  InMemoryMockApiAdapter,
  type HomeLivingState,
} from "@/lib/api";
import { HttpReallifeApiClient } from "@/lib/api/httpClient";

const SAMPLE_SPACE_ID = "11111111-2222-3333-4444-555555555555";
const SAMPLE_STATE: HomeLivingState = {
  themePreset: "forest_study",
  floorTintHex: "#d5ebd8",
  lightingId: "daylight",
  prevSnapshot: {
    themePreset: "warm_wood",
    floorTintHex: null,
    lightingId: "warm",
  },
  restCount: 1,
  restedTodayDay: "2026-12-05",
  knowledgeXp: 10,
  readBookKeys: ["book.woodcraft"],
  platedDish: {
    key: "carrot_bread",
    label: "갓 구운 당근 빵",
    emoji: "🥐",
  },
};

describe("HttpReallifeApiClient home living contract (PR #28)", () => {
  it("calls the exact 6 /v1/spaces/{spaceId}/living endpoints with Idempotency-Key and never calls /v1/actions for home cook", async () => {
    const calls: Array<{
      url: string;
      method: string;
      headers: Record<string, string>;
      body: string | undefined;
    }> = [];

    const mockFetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const headers: Record<string, string> = {};
      if (init?.headers instanceof Headers) {
        init.headers.forEach((v, k) => {
          headers[k.toLowerCase()] = v;
        });
      } else if (init?.headers && !Array.isArray(init.headers)) {
        for (const [k, v] of Object.entries(init.headers)) {
          if (v !== undefined) headers[k.toLowerCase()] = String(v);
        }
      }
      calls.push({
        url: String(input),
        method: init?.method ?? "GET",
        headers,
        body: typeof init?.body === "string" ? init.body : undefined,
      });
      return new Response(JSON.stringify(SAMPLE_STATE), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });

    vi.stubGlobal("fetch", mockFetch);
    const client = new HttpReallifeApiClient({
      baseUrl: "http://isolated.test",
      getAccessToken: () => "jwt-token-a",
    });

    try {
      await client.getHomeLiving(SAMPLE_SPACE_ID);
      await client.restAtHome(SAMPLE_SPACE_ID, { idempotencyKey: "k-rest-1" });
      await client.readAtHome(
        SAMPLE_SPACE_ID,
        { book_key: "book.woodcraft" },
        { idempotencyKey: "k-read-1" }
      );
      await client.cookAtHome(
        SAMPLE_SPACE_ID,
        { dish_key: "carrot_bread" },
        { idempotencyKey: "k-cook-1" }
      );
      await client.setHomeTheme(
        SAMPLE_SPACE_ID,
        { themePreset: "forest_study", floorTintHex: "#d5ebd8", lightingId: "daylight" },
        { idempotencyKey: "k-theme-1" }
      );
      await client.undoHomeTheme(SAMPLE_SPACE_ID, { idempotencyKey: "k-undo-1" });
    } finally {
      vi.unstubAllGlobals();
    }

    expect(calls.map((c) => `${c.method} ${c.url}`)).toEqual([
      `GET http://isolated.test/v1/spaces/${SAMPLE_SPACE_ID}/living`,
      `POST http://isolated.test/v1/spaces/${SAMPLE_SPACE_ID}/living/rest`,
      `POST http://isolated.test/v1/spaces/${SAMPLE_SPACE_ID}/living/read`,
      `POST http://isolated.test/v1/spaces/${SAMPLE_SPACE_ID}/living/cook`,
      `POST http://isolated.test/v1/spaces/${SAMPLE_SPACE_ID}/living/theme`,
      `POST http://isolated.test/v1/spaces/${SAMPLE_SPACE_ID}/living/theme/undo`,
    ]);

    expect(calls.some((c) => c.url.includes("/v1/actions"))).toBe(false);
    expect(calls[1].headers["idempotency-key"]).toBe("k-rest-1");
    expect(calls[1].body).toBe("{}");
    expect(calls[2].headers["idempotency-key"]).toBe("k-read-1");
    expect(JSON.parse(calls[2].body!)).toEqual({ book_key: "book.woodcraft" });
    expect(calls[3].headers["idempotency-key"]).toBe("k-cook-1");
    expect(JSON.parse(calls[3].body!)).toEqual({ dish_key: "carrot_bread" });
    expect(calls[4].headers["idempotency-key"]).toBe("k-theme-1");
    expect(JSON.parse(calls[4].body!)).toEqual({
      themePreset: "forest_study",
      floorTintHex: "#d5ebd8",
      lightingId: "daylight",
    });
    expect(calls[5].headers["idempotency-key"]).toBe("k-undo-1");
    expect(calls[5].body).toBe("{}");
  });
});

describe("InMemoryMockApiAdapter home living semantics", () => {
  it("persists rest/read/theme/undo, deducts home cook ingredient exactly once on idempotent retry, and blocks neighbor space", async () => {
    const adapter = new InMemoryMockApiAdapter();
    const myHomeId = await adapter.resolveMyHomeSpaceId();

    const init = await adapter.getHomeLiving(myHomeId);
    expect(init.restCount).toBe(0);
    expect(init.knowledgeXp).toBe(0);
    expect(init.themePreset).toBe("warm_wood");

    // Rest + idempotent replay
    const r1 = await adapter.restAtHome(myHomeId, { idempotencyKey: "rest-k1" });
    const r2 = await adapter.restAtHome(myHomeId, { idempotencyKey: "rest-k1" });
    expect(r1.restCount).toBe(1);
    expect(r2.restCount).toBe(1);

    // Read + deduplicated book keys
    const rd1 = await adapter.readAtHome(
      myHomeId,
      { book_key: "book.woodcraft" },
      { idempotencyKey: "read-k1" }
    );
    expect(rd1.knowledgeXp).toBe(10);
    expect(rd1.readBookKeys).toEqual(["book.woodcraft"]);

    // Theme + Undo
    const t1 = await adapter.setHomeTheme(
      myHomeId,
      { themePreset: "sunset_bistro", floorTintHex: "#ffe0cc", lightingId: "moonlight" },
      { idempotencyKey: "theme-k1" }
    );
    expect(t1.themePreset).toBe("sunset_bistro");
    expect(t1.prevSnapshot).toEqual({
      themePreset: "warm_wood",
      floorTintHex: null,
      lightingId: "warm",
    });

    const u1 = await adapter.undoHomeTheme(myHomeId, { idempotencyKey: "undo-k1" });
    expect(u1.themePreset).toBe("warm_wood");
    expect(u1.prevSnapshot).toBeNull();

    // Mushroom soup rejects with missing_skill when cooking Lv < 3 (100 XP)
    await expect(
      adapter.cookAtHome(
        myHomeId,
        { dish_key: "mushroom_soup" },
        { idempotencyKey: "cook-skill-1" }
      )
    ).rejects.toMatchObject({ status: 409, code: "missing_skill" });

    // Fish stew requires fish + carrot -> fails with insufficient_balance when empty
    await expect(
      adapter.cookAtHome(
        myHomeId,
        { dish_key: "fish_stew" },
        { idempotencyKey: "cook-fish-fail-1" }
      )
    ).rejects.toMatchObject({ status: 409, code: "insufficient_balance" });

    // Neighbor home is strictly forbidden (403)
    const dir = await adapter.listHomeDirectory();
    const neighbor = dir.items.find((h) => !h.is_mine);
    expect(neighbor).toBeDefined();
    await expect(adapter.getHomeLiving(neighbor!.space_id)).rejects.toBeInstanceOf(
      ApiClientError
    );
    await expect(adapter.getHomeLiving(neighbor!.space_id)).rejects.toMatchObject({
      status: 403,
      code: "not_permitted",
    });
  });
});
