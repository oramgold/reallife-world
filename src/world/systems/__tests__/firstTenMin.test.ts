import { describe, expect, it } from "vitest";
import {
  advanceFirstTenState,
  canCarePlazaToday,
  carePlazaProp,
  getUnplayedBranch,
  INITIAL_FIRST_TEN,
  isNextDayReturn,
  startOtherBranch,
  type FirstTenState,
} from "../firstTenMin";

describe("firstTenMin state machine", () => {
  it("completes Branch A Day 1 -> Day 2, enforces 1/day Plaza warmth care, and unlocks Branch B while keeping completedBranches", () => {
    let s: FirstTenState = {
      ...INITIAL_FIRST_TEN,
      branch: "feast",
      step: "clue_1",
    };

    // Day 1: clue_1 -> clue_2 -> deliver -> day1_done
    s = advanceFirstTenState(s, "2026-12-05").next;
    expect(s.step).toBe("clue_2");
    s = advanceFirstTenState(s, "2026-12-05").next;
    expect(s.step).toBe("deliver");
    s = advanceFirstTenState(s, "2026-12-05").next;
    expect(s.step).toBe("day1_done");
    expect(s.day1CompletedKstDay).toBe("2026-12-05");
    expect(isNextDayReturn(s, "2026-12-05")).toBe(false);

    // Daily Plaza warmth care: allowed once on 2026-12-05, blocked second time same day
    expect(canCarePlazaToday(s, "2026-12-05")).toBe(true);
    const care1 = carePlazaProp(s, "2026-12-05");
    s = care1.next;
    expect(s.plazaWarmthCount).toBe(1);
    expect(care1.toast).toContain("1일째");
    expect(canCarePlazaToday(s, "2026-12-05")).toBe(false);
    expect(carePlazaProp(s, "2026-12-05").toast).toBeNull();

    // Day 2 return on 2026-12-06
    expect(isNextDayReturn(s, "2026-12-06")).toBe(true);
    expect(canCarePlazaToday(s, "2026-12-06")).toBe(true);
    s = advanceFirstTenState(s, "2026-12-06").next;
    expect(s.step).toBe("day2_done");
    expect(s.completedBranches).toEqual(["feast"]);

    // Second branch unlock (lantern_path) preserves completedBranches=["feast"]
    expect(getUnplayedBranch(s)).toBe("lantern_path");
    s = startOtherBranch(s);
    expect(s.branch).toBe("lantern_path");
    expect(s.step).toBe("clue_1");
    expect(s.completedBranches).toEqual(["feast"]);

    // Completing Branch B Day 1 -> Day 2 leaves both branches completed
    s = advanceFirstTenState(s, "2026-12-06").next; // clue_2
    s = advanceFirstTenState(s, "2026-12-06").next; // deliver
    s = advanceFirstTenState(s, "2026-12-06").next; // day1_done
    s = advanceFirstTenState(s, "2026-12-07").next; // day2_done
    expect(s.completedBranches).toEqual(["feast", "lantern_path"]);
    expect(getUnplayedBranch(s)).toBeNull();
  });
});
