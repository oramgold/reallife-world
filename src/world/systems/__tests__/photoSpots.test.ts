import { describe, expect, it } from "vitest";
import {
  capturePhotoSpot,
  hasAllFivePhotos,
  INITIAL_COZY_EXTRAS,
  PHOTO_SPOTS,
  recordCampfireRoundResult,
} from "../photoSpots";

describe("photoSpots & campfire minigame state", () => {
  it("captures all 5 zone photo spots idempotently and unlocks Gallery Board on the 5th", () => {
    let state = { ...INITIAL_COZY_EXTRAS };
    let unlockedOnFifth = false;

    for (let i = 0; i < PHOTO_SPOTS.length; i += 1) {
      const spot = PHOTO_SPOTS[i];
      const res = capturePhotoSpot(state, spot.id, "2026-12-05");
      expect(res.isNew).toBe(true);
      state = res.next;

      // Duplicate capture is idempotent
      const dup = capturePhotoSpot(state, spot.id, "2026-12-05");
      expect(dup.isNew).toBe(false);
      expect(dup.next).toBe(state);

      expect(res.unlockedGalleryBoard).toBe(i === 4);
      if (i === 4) {
        unlockedOnFifth = res.unlockedGalleryBoard;
      }
    }

    expect(hasAllFivePhotos(state)).toBe(true);
    expect(unlockedOnFifth).toBe(true);
  });

  it("tracks campfire best score and play count cleanly", () => {
    let state = { ...INITIAL_COZY_EXTRAS };
    const r1 = recordCampfireRoundResult(state, 210, "2026-12-05");
    expect(r1.isNewBest).toBe(true);
    expect(r1.next.campfireBestScore).toBe(210);
    expect(r1.next.campfirePlays).toBe(1);

    const r2 = recordCampfireRoundResult(r1.next, 180, "2026-12-05");
    expect(r2.isNewBest).toBe(false);
    expect(r2.next.campfireBestScore).toBe(210);
    expect(r2.next.campfirePlays).toBe(2);

    const r3 = recordCampfireRoundResult(r2.next, 300, "2026-12-06");
    expect(r3.isNewBest).toBe(true);
    expect(r3.next.campfireBestScore).toBe(300);
    expect(r3.next.campfirePlays).toBe(3);
  });
});
