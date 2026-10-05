import { describe, expect, test } from "bun:test";
import { createArenaFood, pickFoodKind } from "../src/lib/game/food";
import { matchPayout } from "../src/lib/economy";

describe("arena food rules", () => {
  test("uses the exact 70/25/5 distribution boundaries", () => {
    expect(pickFoodKind(0)).toBe("iceCream");
    expect(pickFoodKind(0.699999)).toBe("iceCream");
    expect(pickFoodKind(0.7)).toBe("burger");
    expect(pickFoodKind(0.949999)).toBe("burger");
    expect(pickFoodKind(0.95)).toBe("pizza");
  });

  test("awards 1, 5, and 15 growth", () => {
    expect(createArenaFood({ x: 0, y: 0 }, 0).value).toBe(1);
    expect(createArenaFood({ x: 0, y: 0 }, 0.7).value).toBe(5);
    expect(createArenaFood({ x: 0, y: 0 }, 0.95).value).toBe(15);
  });
});

describe("score coin rewards", () => {
  test("awards exactly one coin per three complete score points", () => {
    expect(matchPayout(0)).toBe(0);
    expect(matchPayout(2)).toBe(0);
    expect(matchPayout(3)).toBe(1);
    expect(matchPayout(30)).toBe(10);
  });
});