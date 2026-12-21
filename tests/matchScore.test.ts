import { describe, expect, test } from "bun:test";
import { matchScoreSchema, scoreFromLength } from "../src/lib/game/matchScore";
import { matchPayout } from "../src/lib/economy";

describe("fractional private-match food scores", () => {
  test("keeps half points through score validation and rewarded revival", () => {
    for (const growth of [1.5, 7.5, 22.5]) {
      const score = scoreFromLength(30 + growth, 30);
      expect(score).toBe(growth);
      expect(matchScoreSchema.parse(score)).toBe(growth);
      expect(30 + score).toBe(30 + growth);
    }
  });
  test("continues paying only complete groups of three score points", () => {
    expect(matchPayout(1.5)).toBe(0);
    expect(matchPayout(7.5)).toBe(10);
    expect(matchPayout(22.5)).toBe(35);
  });
  test("keeps score bounds and rejects invalid numbers", () => {
    for (const score of [-1, Infinity, NaN, 1_000_001]) {
      expect(matchScoreSchema.safeParse(score).success).toBe(false);
    }
  });
});