import { expect, test } from "bun:test";
import { cosmeticsSchema } from "../src/lib/game/liveProtocol";
import { LiveWorld } from "../src/lib/game/liveEngine";
import { drawSnakeModel } from "../src/lib/game/renderSnake";

const base = { color: "#b31942", glow: "#0a3161" };

test("flags pass validation, bad values are dropped, old clients still join", () => {
  expect(cosmeticsSchema.parse({ ...base, flag: "🇮🇳" }).flag).toBe("🇮🇳");
  expect(cosmeticsSchema.parse({ ...base, flag: "<b>x" }).flag).toBe("");
  expect(cosmeticsSchema.parse(base).flag).toBe("");
});

test("the server world broadcasts each player's flag", () => {
  const world = new LiveWorld();
  world.spawn({ id: "p1", name: "Asha", bot: false, ...cosmeticsSchema.parse({ ...base, flag: "🇮🇳" }) });
  expect(world.snapshot().snakes.find((s) => s.id === "p1")?.flag).toBe("🇮🇳");
});

test("the shared renderer writes the flag beside the name", () => {
  const text: string[] = [];
  const ctx = new Proxy({} as Record<string, unknown>, {
    get: (_, key) => key === "fillText" ? (value: string) => text.push(value)
      : key === "measureText" ? () => ({ width: 40 }) : () => undefined,
    set: () => true,
  }) as unknown as CanvasRenderingContext2D;
  drawSnakeModel(ctx, { id: "p1", points: [{ x: 50, y: 50 }], radius: 11, angle: 0, ...base, name: "Asha", flag: "🇮🇳" }, 100, 100, 0);
  expect(text).toContain("🇮🇳 Asha");
});
