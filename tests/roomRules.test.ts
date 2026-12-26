import { expect, test } from "bun:test";
import { capMatchStats } from "../src/lib/game/roomRules";

test("keeps believable stats and caps impossible ones", () => {
  expect(capMatchStats(450, 4, 60)).toEqual({ score: 450, kills: 4 });
  expect(capMatchStats(999_999, 500, 60)).toEqual({ score: 3900, kills: 23 });
  expect(capMatchStats(999_999, 500, -5)).toEqual({ score: 300, kills: 3 });
});
