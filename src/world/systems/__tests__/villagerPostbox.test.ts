import { describe, expect, it } from "vitest";
import { INITIAL_FIRST_TEN } from "../firstTenMin";
import {
  getDailyVillagerLetter,
  hasFriendshipGarland,
  hasUnreadLetterToday,
  INITIAL_POSTBOX_STATE,
  submitLetterReply,
} from "../villagerPostbox";

describe("villagerPostbox system", () => {
  it.each(["feast", "lantern_path"] as const)("remembers %s only after the plaza work", (branch) => {
    const expected = branch === "feast" ? "letter_sora_soup" : "letter_doyun_lantern";
    const days = Array.from({ length: 14 }, (_, i) => `2026-12-${String(i + 1).padStart(2, "0")}`);
    const day = days.find(day => getDailyVillagerLetter(day, INITIAL_FIRST_TEN).id === expected)!;
    for (const step of ["clue_1", "clue_2", "deliver"] as const) {
      const letter = getDailyVillagerLetter(day, { ...INITIAL_FIRST_TEN, branch, step });
      expect(letter.memoryTag).toBeNull();
      expect(letter.body).not.toMatch(/함께 차린|네가 맞춘/);
    }
    const finished = getDailyVillagerLetter(day, { ...INITIAL_FIRST_TEN, branch, step: "day1_done" });
    expect(finished.memoryTag).toBeTruthy();
  });

  it("enforces 1/KST-day reply, collects unique stamps across days, and unlocks Friendship Garland at 3 stamps", () => {
    let state = { ...INITIAL_POSTBOX_STATE };
    const firstTenFeast = {
      ...INITIAL_FIRST_TEN,
      branch: "feast" as const,
      step: "day1_done" as const,
      realLifeConnectedCount: 2,
    };

    const days = ["2026-12-05", "2026-12-06", "2026-12-07"];
    let unlockedGarlandOnDay3 = false;

    for (let i = 0; i < days.length; i += 1) {
      const day = days[i];
      expect(hasUnreadLetterToday(state, day)).toBe(true);
      const letter = getDailyVillagerLetter(day, firstTenFeast);
      const res = submitLetterReply(state, day, letter, letter.replies[0].id);
      expect(res.responseText).toBeTruthy();
      state = res.next;
      expect(hasUnreadLetterToday(state, day)).toBe(false);

      // Same-day second reply is a no-op
      const dup = submitLetterReply(state, day, letter, letter.replies[1].id);
      expect(dup.responseText).toBeNull();
      expect(dup.next).toBe(state);

      if (i === 2) {
        unlockedGarlandOnDay3 = res.unlockedNewGarland;
      }
    }

    expect(state.unlockedStamps.length).toBe(3);
    expect(hasFriendshipGarland(state)).toBe(true);
    expect(unlockedGarlandOnDay3).toBe(true);
  });
});
