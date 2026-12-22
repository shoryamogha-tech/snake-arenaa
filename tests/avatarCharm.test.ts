import { describe, expect, test } from "bun:test";
import { charmOffset, smoothCharm } from "../src/lib/game/avatarCharm";

describe("head-tethered avatar motion", () => {
  test("floats clear of the face and trails the direction of travel", () => {
    const right = charmOffset(10, 0, 0), left = charmOffset(10, Math.PI, 0);
    expect(right.y).toBeLessThan(-20);
    expect(right.x).toBeLessThan(0);
    expect(left.x).toBeGreaterThan(0);
    expect(Math.hypot(right.x, right.y)).toBeLessThan(40);
  });
  test("follows turns smoothly and is independent of refresh rate", () => {
    const start = { x: 0, y: -30, time: 0 }, target = { x: 15, y: -35 };
    const half = smoothCharm(start, target, 50);
    expect(half.x).toBeGreaterThan(0); expect(half.x).toBeLessThan(15);
    expect(smoothCharm(half, target, 100).x).toBeCloseTo(smoothCharm(start, target, 100).x, 8);
    expect(smoothCharm(start, target, 1000)).toEqual({ ...target, time: 1000 });
  });
});