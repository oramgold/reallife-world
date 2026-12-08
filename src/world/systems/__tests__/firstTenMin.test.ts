import { describe, expect, it, vi } from "vitest";
import { shouldLoadServerO2oMissions } from "@/components/O2oMissionModal";
import {
  advanceFirstTenState,
  canCarePlazaToday,
  canRecordRealLifeToday,
  carePlazaProp,
  getRealLifeStoryHook,
  getUnplayedBranch,
  INITIAL_FIRST_TEN,
  isNextDayReturn,
  observeAdventureDay,
  recordRealLifeConnection,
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

  it("provides branch-specific home-friendly real-life hooks and enforces 1/KST-day recording", () => {
    expect(getRealLifeStoryHook(INITIAL_FIRST_TEN)).toBeNull();

    let s: FirstTenState = {
      ...INITIAL_FIRST_TEN,
      branch: "feast",
      step: "day1_done",
      day1CompletedKstDay: "2026-12-05",
    };
    const hookA = getRealLifeStoryHook(s);
    expect(hookA?.villager).toBe("소라");
    expect(canRecordRealLifeToday(s, "2026-12-05")).toBe(true);

    const rec1 = recordRealLifeConnection(s, "2026-12-05");
    s = rec1.next;
    expect(s.realLifeConnectedCount).toBe(1);
    expect(rec1.toast).toContain("교환 불가");
    expect(canRecordRealLifeToday(s, "2026-12-05")).toBe(false);
    expect(recordRealLifeConnection(s, "2026-12-05").toast).toBeNull();

    // Next KST day allows recording again
    expect(canRecordRealLifeToday(s, "2026-12-06")).toBe(true);
    const rec2 = recordRealLifeConnection(
      { ...s, branch: "lantern_path" },
      "2026-12-06"
    );
    expect(rec2.next.realLifeConnectedCount).toBe(2);
    expect(rec2.toast).toContain("도윤");
  });

  it("skips server O2O mission list query only in local experience and preserves LIVE mode", () => {
    expect(shouldLoadServerO2oMissions("mock")).toBe(false);
    expect(shouldLoadServerO2oMissions("mock", true)).toBe(false);
    expect(shouldLoadServerO2oMissions("http", true)).toBe(false);
    expect(shouldLoadServerO2oMissions("http", false)).toBe(true);
    expect(shouldLoadServerO2oMissions("http")).toBe(true);
  });
});

describe.each(["feast", "lantern_path"] as const)("%s return to the plaza", (branch) => {
  it("unlocks the next chapter at Seoul midnight and refreshes after suspension", () => {
    vi.useFakeTimers();
    const tab = Object.assign(new EventTarget(), { location: { search: "" } });
    const page = Object.assign(new EventTarget(), { visibilityState: "visible" });
    vi.stubGlobal("window", tab);
    vi.stubGlobal("document", page);
    vi.setSystemTime(new Date("2026-12-05T14:59:59.999Z"));
    let today = "";
    const stop = observeAdventureDay((day) => { today = day; });
    try {
      const state = advanceFirstTenState({ ...INITIAL_FIRST_TEN, branch, step: "deliver" }, today).next;
      expect(isNextDayReturn(state, today)).toBe(false);
      vi.advanceTimersByTime(1);
      expect(today).toBe("2026-12-06");
      expect(isNextDayReturn(state, today)).toBe(true);
      vi.setSystemTime(new Date("2026-12-07T16:00:00Z"));
      page.dispatchEvent(new Event("visibilitychange"));
      expect(today).toBe("2026-12-08");
      const complete = advanceFirstTenState(state, today).next;
      expect(complete.completedBranches).toEqual([branch]);
      expect(advanceFirstTenState(complete, today).next).toBe(complete);
    } finally {
      stop();
      vi.unstubAllGlobals();
      vi.useRealTimers();
    }
  });
});
