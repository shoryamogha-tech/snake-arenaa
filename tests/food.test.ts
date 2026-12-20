import { describe, expect, test } from "bun:test";
import { createArenaFood, pickFoodKind, createGroupedFoodSpawner, FOOD_GROUP_RADIUS, MAGNET_DURATION_MS, MAGNET_RADIUS } from "../src/lib/game/food";
import { matchPayout } from "../src/lib/economy";

describe("arena food rules", () => {
  test("uses the exact 70/25/5 distribution boundaries", () => {
    expect(pickFoodKind(0)).toBe("iceCream");
    expect(pickFoodKind(0.699999)).toBe("iceCream");
    expect(pickFoodKind(0.7)).toBe("burger");
    expect(pickFoodKind(0.949999)).toBe("burger");
    expect(pickFoodKind(0.95)).toBe("pizza");
  });

  test("triples every food growth value to 3, 15, and 45", () => {
    expect(createArenaFood({ x: 0, y: 0 }, 0).value).toBe(3);
    expect(createArenaFood({ x: 0, y: 0 }, 0.7).value).toBe(15);
    expect(createArenaFood({ x: 0, y: 0 }, 0.95).value).toBe(45);
  });
});

describe("score coin rewards", () => {
  test("awards five coins per three complete score points", () => {
    expect(matchPayout(0)).toBe(0);
    expect(matchPayout(2)).toBe(0);
    expect(matchPayout(3)).toBe(5);
    expect(matchPayout(30)).toBe(50);
  });
});

describe("larger grouped food and magnets", () => {
  test("doubles food size", () => {
    expect(createArenaFood({ x: 0, y: 0 }, 0).r).toBe(12);
    expect(createArenaFood({ x: 0, y: 0 }, .7).r).toBe(18);
    expect(createArenaFood({ x: 0, y: 0 }, .95).r).toBe(22);
  });
  test("spawns eight foods around each center, including replacement groups", () => {
    let centers = 0;
    const spawn = createGroupedFoodSpawner(() => ({ x: ++centers * 1000, y: 0 }), () => .5);
    const group = Array.from({ length: 8 }, spawn);
    expect(centers).toBe(1);
    expect(group.every(f => Math.hypot(f.x - 1000, f.y) <= FOOD_GROUP_RADIUS)).toBe(true);
    expect(new Set(group.map(f => `${f.x},${f.y}`)).size).toBe(8);
    expect(spawn().x).toBeGreaterThan(1900);
    expect(centers).toBe(2);
  });
  test("magnet lasts ten seconds with an expanded collection radius", () => {
    expect(MAGNET_DURATION_MS).toBe(10_000);
    expect(MAGNET_RADIUS).toBe(180);
  });
});
