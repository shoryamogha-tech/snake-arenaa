import { beforeEach, expect, test } from "bun:test";
import { addLocalXp, levelInfo, levelName, setServerXp, totalXp, xpToNext } from "../src/lib/levels";
import { foodAhead, mouthSize, updateMouth } from "../src/lib/game/eating";

const store = new Map<string, string>();
Object.assign(globalThis, {
  window: { dispatchEvent: () => true },
  localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) },
});
beforeEach(() => store.clear());

test("50 named levels need more XP each time", () => {
  expect([1, 5, 11, 25, 31, 50].map(levelName)).toEqual(["Lv. 1 Beginner I", "Lv. 5 Beginner V", "Lv. 11 Challenger I", "Lv. 25 Expert V", "Lv. 31 Master I", "Lv. 50 Legend X"]);
  for (let l = 2; l < 50; l++) expect(xpToNext(l)).toBeGreaterThan(xpToNext(l - 1));
  expect(levelInfo(49).level).toBe(1);
  expect(levelInfo(50).level).toBe(2);
  expect(levelInfo(1e9)).toMatchObject({ level: 50, needed: 0, difficulty: "Extreme" });
});

test("XP is saved and a match is awarded once", () => {
  setServerXp(100, false);
  expect(addLocalXp(40, "room:1")).toBe(true);
  expect(addLocalXp(40, "room:1")).toBe(false);
  expect(totalXp()).toBe(140);
});

test("mouth opens toward food and bites when the score rises", () => {
  expect(foodAhead([{ x: 20, y: 0 }], { x: 0, y: 0 }, 0, 50)).toBe(true);
  expect(foodAhead([{ x: -20, y: 0 }], { x: 0, y: 0 }, 0, 50)).toBe(false);
  let m = updateMouth(undefined, true, 0, 0);
  m = updateMouth(m, true, 0, 100);
  expect(m.open).toBeGreaterThan(0.4);
  m = updateMouth(m, false, 5, 116);
  expect(mouthSize(m, 116)).toBe(1);
});

test("avatar swings while turning and settles when straight", async () => {
  const { turnSwing } = await import("../src/lib/game/avatarCharm");
  let s = turnSwing(undefined, 0, 0);
  for (let i = 1; i <= 10; i++) s = turnSwing(s, i * 0.1, i * 16);
  expect(s.swing).toBeGreaterThan(0.5);
  for (let i = 11; i <= 80; i++) s = turnSwing(s, 1, i * 16);
  expect(Math.abs(s.swing)).toBeLessThan(0.05);
});
