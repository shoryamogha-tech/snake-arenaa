import { describe, expect, test } from "bun:test";
import { priceFor, COINS_PER_KILL, matchPayout, matchReward, remainingScorePayout } from "../src/lib/economy";

describe("50% increase only for the last five products", () => {
  test("exactly the last five paid products cost 3,000 in every category", () => {
    for (const kind of ["skin", "theme", "effect", "avatar"]) {
      for (let index = 1; index < 10; index++) {
        expect(priceFor(index, 10, `${kind}:standard`)).toBe(index >= 5 ? 3000 : 2000);
      }
    }
  });
  test("skull base prices stay unchanged unless the skull is among the last five", () => {
    for (const key of ["avatar:skull", "avatar:skull-bones"]) {
      expect(priceFor(1, 10, key)).toBe(3000);
      expect(priceFor(9, 10, key)).toBe(4500);
    }
  });
  test("starter cosmetics stay free", () => {
    expect(priceFor(0, 10)).toBe(0);
  });
  test("kill rewards stay unchanged while score rewards are five times higher", () => {
    expect(COINS_PER_KILL).toBe(30);
    expect(matchPayout(300)).toBe(500);
  });
});

describe("five-times score payout", () => {
  test("multiplies complete three-point rewards by five", () => {
    expect(matchPayout(0)).toBe(0);
    expect(matchPayout(2)).toBe(0);
    expect(matchPayout(3)).toBe(5);
    expect(matchPayout(8)).toBe(10);
    expect(matchPayout(1000)).toBe(1665);
    expect(matchPayout(-10)).toBe(0);
    expect(matchPayout(Infinity)).toBe(0);
  });
  test("settling death, respawn, or match end never pays the same score twice", () => {
    expect(remainingScorePayout(300, 0)).toBe(500);
    expect(remainingScorePayout(300, 500)).toBe(0);
    expect(remainingScorePayout(303, 500)).toBe(5);
    expect(remainingScorePayout(200, 500)).toBe(0);
  });
  test("persisted results use five-times score coins and unchanged kill coins", () => {
    expect(matchReward(300, 2)).toBe(560);
    expect(matchReward(0, 2)).toBe(60);
    expect(matchReward(1_000_000, 500)).toBe(1681665);
  });
});