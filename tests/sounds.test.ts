import { expect, test } from "bun:test";
import { playSfx } from "../src/lib/sfx";

test("kill and food sounds play, do not stack, and can be switched off", () => {
  const store = new Map<string, string>();
  let started = 0, clock = 1;
  const node = () => ({ type: "", connect: (n: unknown) => n, start: () => void started++, stop: () => {},
    frequency: { setValueAtTime() {}, exponentialRampToValueAtTime() {} },
    gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {}, linearRampToValueAtTime() {} } });
  class Audio { state = "running"; destination = {}; get currentTime() { return clock; } createOscillator = node; createGain = node; resume = async () => {}; }
  Object.assign(globalThis, { window: { AudioContext: Audio }, localStorage: { getItem: (k: string) => store.get(k) ?? null } });
  playSfx("kill", 80);
  const first = started;
  expect(first).toBeGreaterThan(0);
  playSfx("kill", 80);
  expect(started).toBe(first);
  clock = 2; store.set("slitherKillSound", "off"); playSfx("kill", 80);
  store.set("slitherEatSound", "off"); playSfx("eat", 80);
  expect(started).toBe(first);
});
