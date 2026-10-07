import { describe, expect, test } from "bun:test";
import { priceFor, COINS_PER_KILL, matchPayout } from "../src/lib/economy";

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
  test("earned score and kill rewards are unchanged", () => {
    expect(COINS_PER_KILL).toBe(30);
    expect(matchPayout(300)).toBe(100);
  });
});