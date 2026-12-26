import { expect, test } from "bun:test";
import { createSharedFood } from "../src/lib/game/sharedFood";

test("players see the same food and only the first claim wins", () => {
  const host = createSharedFood("room:1", 50, 100, 90);
  const guest = createSharedFood("room:1", 50, 100, 90);
  expect(guest.items).toEqual(host.items);
  expect(host.claim(3, 0)).toBe(true);
  expect(host.claim(3, 0)).toBe(false);
  for (const [i, g] of host.changed()) guest.advance(i, g);
  expect(guest.items).toEqual(host.items);
  guest.advance(3, 0); // a late, older message changes nothing
  expect(guest.generations[3]).toBe(1);
});
