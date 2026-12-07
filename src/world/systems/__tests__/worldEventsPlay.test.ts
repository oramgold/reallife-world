import { describe, expect, it } from "vitest";
import {
  EMOTE_OPTIONS,
  hasBeachBottleToday,
  INITIAL_WORLD_EVENTS_PLAY,
  makeShootingStarWish,
  pickupBeachBottle,
} from "../worldEventsPlay";

describe("worldEventsPlay living interactions", () => {
  it("enforces 1/KST-day beach bottle pickup and collects unique notes across days", () => {
    let s = { ...INITIAL_WORLD_EVENTS_PLAY };
    expect(hasBeachBottleToday(s, "2026-12-05")).toBe(true);

    const p1 = pickupBeachBottle(s, "2026-12-05");
    expect(p1.note).not.toBeNull();
    s = p1.next;
    expect(s.collectedBottleIds.length).toBe(1);
    expect(hasBeachBottleToday(s, "2026-12-05")).toBe(false);

    // Same-day duplicate returns null
    expect(pickupBeachBottle(s, "2026-12-05").note).toBeNull();

    // Next day gives a new unique bottle note
    const p2 = pickupBeachBottle(s, "2026-12-06");
    expect(p2.note).not.toBeNull();
    expect(p2.next.collectedBottleIds.length).toBe(2);
  });

  it("records shooting star wishes and exposes 4 emote reactions", () => {
    expect(EMOTE_OPTIONS.length).toBe(4);
    const w1 = makeShootingStarWish(INITIAL_WORLD_EVENTS_PLAY, "2026-12-05");
    expect(w1.next.starWishesCount).toBe(1);
    expect(w1.toast).toContain("1회");
  });
});
