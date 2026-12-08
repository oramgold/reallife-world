import { describe, expect, it } from "vitest";
import {
  choose,
  lastVisit,
  readDiary,
  resultFor,
  type Activity,
  type Diary,
} from "../villageLife";
const day = "2026-12-09";
function play(id: Activity, moves: number[]) {
  let diary: Diary = {};
  moves.forEach((n, i) => {
    diary = choose(diary, id, day, moves.slice(0, i), n);
  });
  return diary;
}
describe("마을 생활", () => {
  it("recognises the requested dish and remembers the regular after starting another day", () => {
    const meal = play("diner", [0, 1, 2]);
    expect(resultFor("diner", meal.diner![0].picks).echo).toContain(
      "늘 먹던 생선 맑은국",
    );
    expect(resultFor("diner", [0, 1, 0]).echo).toContain("새 주문");
    expect(choose(meal, "diner", day, [0, 1, 2], 0)).toBe(meal);
    const tomorrow = choose(meal, "diner", "2026-12-10", [], 1);
    expect(
      lastVisit(readDiary(JSON.stringify(tomorrow)), "diner", "2026-12-10"),
    ).toEqual(meal.diner![0]);
  });
  it("requires two different listeners and retains the DJ's tune on reload", () => {
    const first = play("radio", [1]);
    expect(choose(first, "radio", day, [1], 1)).toBe(first);
    expect(choose(first, "radio", day, [], 2)).toBe(first);
    const broadcast = readDiary(JSON.stringify(play("radio", [1, 0, 2])));
    expect(resultFor("radio", broadcast.radio![0].picks).echo).toContain(
      "별의 자장가",
    );
    expect(lastVisit(broadcast, "radio", day)).toBeUndefined();
  });
  it.each([0, 1, 2])(
    "plays the sensory dream route %i and recovers after a wrong turn",
    (n) => {
      const entry = play("dream", [n]);
      expect(choose(entry, "dream", day, [n], (n + 1) % 3)).toBe(entry);
      expect(play("dream", [n, n, n]).dream![0].picks).toHaveLength(3);
    },
  );
  it("ignores invalid or corrupt stored visits", () => {
    expect(readDiary("{")).toEqual({});
    expect(
      readDiary(
        JSON.stringify({
          dream: [{ day, picks: [1, 2] }],
          radio: [{ day, picks: [3] }],
        }),
      ),
    ).toEqual({ dream: [], radio: [] });
  });
});
