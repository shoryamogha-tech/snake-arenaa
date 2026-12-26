import { expect, test } from "bun:test";
import { createArenaFx } from "../src/lib/game/arenaFx";
import { easeBody, evenPoints } from "../src/lib/game/bodyShape";

test("effects react to spawn, eating and death, and expire", () => {
  const fx = createArenaFx();
  const at = { x: 0, y: 0 };
  fx.track("me", at, 0, true, "#fff", true, 0);
  fx.track("me", at, 1.5, true, "#fff", true, 10);
  fx.track("me", at, 1.5, false, "#fff", true, 20);
  expect(fx.effects.map((e) => e.kind)).toEqual(["ring", "ring", "text", "burst"]);
  for (let i = 0; i < 200; i++) fx.track("x", { x: i * 1000, y: 0 }, 0, true, "#fff", false, 30);
  expect(fx.effects.length).toBeLessThanOrEqual(40);
  fx.draw(new Proxy({}, { get: () => () => undefined, set: () => true }) as CanvasRenderingContext2D, (x, y) => ({ x, y }), 5000);
  expect(fx.effects).toHaveLength(0);
});

test("bodies are evenly spaced and remote bodies glide", () => {
  const even = evenPoints([{ x: 0, y: 0 }, { x: 30, y: 0 }], 10);
  expect(even.slice(0, 4).map((p) => p.x)).toEqual([0, 10, 20, 30]);
  const next = easeBody([{ x: 0, y: 0 }], [{ x: 20, y: 0 }], 16)[0]!;
  expect(next.x).toBeGreaterThan(0);
  expect(next.x).toBeLessThan(20);
});
