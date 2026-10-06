import { describe, expect, test } from "bun:test";
import { priceFor, RARITY, COINS_PER_KILL, matchPayout } from "../src/lib/economy";

describe("50% cosmetic price increase", () => {
  test("all paid standard cosmetics cost 3,000 instead of 2,000", () => {
    for (const [rarity, tier] of Object.entries(RARITY)) {
      if (rarity !== "starter") expect(tier.price).toBe(3000);
    }
    for (const kind of ["skin", "theme", "effect", "avatar"]) {
      expect(priceFor(1, 10, `${kind}:standard`)).toBe(3000);
    }
  });
  test("both skull avatars cost 4,500 instead of 3,000", () => {
    expect(priceFor(1, 10, "avatar:skull")).toBe(4500);
    expect(priceFor(2, 10, "avatar:skull-bones")).toBe(4500);
  });
  test("starter cosmetics stay free", () => {
    expect(priceFor(0, 10)).toBe(0);
  });
  test("earned score and kill rewards are unchanged", () => {
    expect(COINS_PER_KILL).toBe(30);
    expect(matchPayout(300)).toBe(100);
  });
});