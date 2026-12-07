import { describe, expect, it } from "vitest";
import {
  EMOTE_OPTIONS,
  getPetBondLevel,
  hasBeachBottleToday,
  hasFortuneCookieToday,
  INITIAL_WORLD_EVENTS_PLAY,
  interactWithPet,
  makeShootingStarWish,
  openFortuneCookie,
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

  it("draws 1/KST-day Starlight Station fortune cookie and levels up pet bond", () => {
    let s = { ...INITIAL_WORLD_EVENTS_PLAY };
    expect(hasFortuneCookieToday(s, "2026-12-05")).toBe(true);
    const f1 = openFortuneCookie(s, "2026-12-05");
    expect(f1.isNew).toBe(true);
    s = f1.next;
    expect(hasFortuneCookieToday(s, "2026-12-05")).toBe(false);
    expect(openFortuneCookie(s, "2026-12-05").isNew).toBe(false);

    expect(getPetBondLevel(s.petBondXp)).toBe(1);
    const b1 = interactWithPet(s, "treat", "dog");
    const b2 = interactWithPet(b1.next, "treat", "dog");
    expect(b2.leveledUp).toBe(true);
    expect(getPetBondLevel(b2.next.petBondXp)).toBe(2);
  });
});
