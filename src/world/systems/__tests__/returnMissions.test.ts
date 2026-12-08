import { describe, expect, it } from "vitest";
import {
  emptyJournal,
  finish,
  PLAZA,
  readJournal,
  STORIES,
  tryMove,
} from "../returnMissions";
import type { Journal, Run, StoryId } from "../returnMissions";

describe("return missions", () => {
  it.each<[StoryId, number[]]>([
    ["ticket", [1]],
    ["bath", [0, 1, 0]],
    ["stars", [1, 2, 0]],
  ])(
    "saves %s in progress and requires the location and return before an ending",
    (id, answer) => {
      let run: Run = { id, moves: [], solved: false };
      expect(tryMove(run, PLAZA, answer[0]).run).toBe(run);
      for (const index of answer) {
        run = tryMove(run, STORIES[id].zone, index).run;
        expect(readJournal(JSON.stringify({ run, memories: [] })).run).toEqual(
          run,
        );
      }
      expect(run.solved).toBe(true);
      const j: Journal = { run, memories: [] };
      expect(finish(j, STORIES[id].zone, 0, "2026-12-08")).toBe(j);
      const first = finish(j, PLAZA, 0, "2026-12-08");
      expect(finish({ ...first, run }, PLAZA, 0, "2026-12-10")).toEqual(first);
      expect(
        finish({ ...first, run }, PLAZA, 1, "2026-12-10").memories,
      ).toHaveLength(2);
    },
  );
  it("resets failed recipes and star paths without spending a resource", () => {
    const run: Run = { id: "bath", moves: [0, 0], solved: false };
    expect(tryMove(run, STORIES.bath.zone, 0).run.moves).toEqual([]);
    expect(
      tryMove({ id: "stars", moves: [1], solved: false }, STORIES.stars.zone, 0)
        .run.moves,
    ).toEqual([]);
  });
  it("recovers from invalid storage and ignores fabricated completion flags", () => {
    expect(readJournal("oops")).toEqual(emptyJournal);
    expect(
      readJournal(
        '{"run":{"id":"bath","moves":[],"solved":true},"memories":[null]}',
      ).run?.solved,
    ).toBe(false);
  });
});
