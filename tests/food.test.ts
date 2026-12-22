import { describe, expect, test } from "bun:test";
import { createArenaFood, pickFoodKind, createRandomFoodSpawner, foodMouthPosition, foodEatingSound, MAGNET_DURATION_MS, MAGNET_RADIUS } from "../src/lib/game/food";
import { matchPayout } from "../src/lib/economy";

describe("arena food rules", () => {
  test("nearby food moves toward the mouth without altering pickup coordinates or power", () => {
    const snake = { x: 0, y: 0, angle: 0, alive: true };
    const far = createArenaFood({ x: 120, y: 0 }, 0);
    expect(foodMouthPosition(far, snake)).toEqual({ x: 120, y: 0 });
    const near = createArenaFood({ x: 50, y: 0 }, 0);
    const at = foodMouthPosition(near, snake);
    expect(at.x).toBeGreaterThan(12);
    expect(at.x).toBeLessThan(50);
    expect(foodMouthPosition({ ...near, x: 18 }, snake)).toEqual({ x: 12, y: 0 });
    expect(near).toMatchObject({ x: 50, y: 0, r: 6, value: 1.5 });
    expect(foodMouthPosition(near, { ...snake, alive: false })).toEqual({ x: 50, y: 0 });
  });
  test("preserves eating sounds independently of reduced food values", () => {
    expect(foodEatingSound("iceCream")).toBe("eat");
    expect(foodEatingSound("burger")).toBe("bigEat");
    expect(foodEatingSound("pizza")).toBe("bigEat");
    expect(foodEatingSound("mass")).toBe("bigEat");
  });
  test("uses the exact 70/25/5 distribution boundaries", () => {
    expect(pickFoodKind(0)).toBe("iceCream");
    expect(pickFoodKind(0.699999)).toBe("iceCream");
    expect(pickFoodKind(0.7)).toBe("burger");
    expect(pickFoodKind(0.949999)).toBe("burger");
    expect(pickFoodKind(0.95)).toBe("pizza");
  });

  test("halves food power exactly to 1.5, 7.5, and 22.5", () => {
    expect(createArenaFood({ x: 0, y: 0 }, 0).value).toBe(1.5);
    expect(createArenaFood({ x: 0, y: 0 }, 0.7).value).toBe(7.5);
    expect(createArenaFood({ x: 0, y: 0 }, 0.95).value).toBe(22.5);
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

describe("random smaller food and unchanged magnets", () => {
  test("halves food size", () => {
    expect(createArenaFood({ x: 0, y: 0 }, 0).r).toBe(6);
    expect(createArenaFood({ x: 0, y: 0 }, .7).r).toBe(9);
    expect(createArenaFood({ x: 0, y: 0 }, .95).r).toBe(11);
  });
  test("every initial food and replacement uses a fresh random point, not a group center", () => {
    let points = 0;
    const spawn = createRandomFoodSpawner(() => ({ x: ++points * 1000, y: -points * 200 }), () => .5);
    const food = Array.from({ length: 8 }, spawn);
    expect(points).toBe(8);
    expect(food.map(f => f.x)).toEqual([1000, 2000, 3000, 4000, 5000, 6000, 7000, 8000]);
    expect(spawn()).toMatchObject({ x: 9000, y: -1800 });
    expect(points).toBe(9);
  });
  test("magnet lasts ten seconds with an expanded collection radius", () => {
    expect(MAGNET_DURATION_MS).toBe(10_000);
    expect(MAGNET_RADIUS).toBe(180);
  });
});
