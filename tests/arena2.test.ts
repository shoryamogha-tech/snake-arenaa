import { expect, test } from "bun:test";
import { topRows } from "../src/components/MiniBoard";
import { botName } from "../src/lib/game/botNames";
import { isSkilledBot, smartSteer } from "../src/lib/game/botBrain";
import { LiveWorld } from "../src/lib/game/liveEngine";
import { LIVE_RULES } from "../src/lib/game/liveProtocol";
import { isSafeSpawn } from "../src/lib/game/spawnSafety";

const view = { x: 0, y: 0, angle: 0, length: 40, centre: { x: 0, y: 0 }, radius: 5000, food: [], bodies: [], prey: [] };

test("skilled bots avoid bodies and walls and go for food", () => {
  expect(smartSteer({ ...view, bodies: [{ x: 120, y: 0 }] }).angle).not.toBe(0);
  expect(Math.cos(smartSteer({ ...view, x: 4850 }).angle)).toBeLessThan(0.5);
  expect(smartSteer({ ...view, food: [{ x: 0, y: 150, value: 20 }] }).angle).toBeGreaterThan(0.8);
  expect(Array.from({ length: 100 }, (_, i) => isSkilledBot(i)).filter(Boolean)).toHaveLength(10);
});

test("bots cannot spawn near or ahead of a player", () => {
  const players = [{ angle: 0, segments: [{ x: 0, y: 0 }] }];
  expect(isSafeSpawn([{ x: 500, y: 0 }], players)).toBe(false);
  expect(isSafeSpawn([{ x: 1500, y: 0 }], players)).toBe(false);
  expect(isSafeSpawn([{ x: -1000, y: 0 }], players)).toBe(true);
});

test("names are unique and the board ranks correctly", () => {
  const taken = new Set<string>();
  const names = Array.from({ length: 200 }, () => botName(taken));
  expect(new Set(names).size).toBe(200);
  expect(names.some((n) => /bot/i.test(n))).toBe(false);
  const rows = topRows(Array.from({ length: 9 }, (_, i) => ({ key: `${i}`, name: `p${i}`, level: 1, score: i, you: i === 0 })));
  expect(rows.map((r) => r.rank)).toEqual([1, 2, 3, 4, 5, 9]);
});

test("online arena is doubled and its bots spawn safely with names and levels", () => {
  expect(LIVE_RULES.radius).toBe(13000);
  const world = new LiveWorld("spawn");
  const me = world.spawn({ id: "me", name: "Asha", bot: false, color: "#fff", glow: "#fff", flag: "", level: 3, avatar: "", effect: "none" });
  const player = { angle: me.angle, segments: me.segments.map(([x, y]) => ({ x, y })) };
  world.fillBots();
  const bots = [...world.snakes.values()].filter((s) => s.bot);
  for (const bot of bots) expect(isSafeSpawn(bot.segments.map(([x, y]) => ({ x, y })), [player])).toBe(true);
  expect(new Set(bots.map((b) => b.name)).size).toBe(bots.length);
  expect(bots.every((b) => (b.level ?? 0) >= 1 && !/bot/i.test(b.name))).toBe(true);
});

test("ordinary bots dodge only when attentive and attack only when bold", async () => {
  const { botMind, casualSteer } = await import("../src/lib/game/botBrain");
  const me = { x: 0, y: 0, angle: 0 }, player = { x: 0, y: 300, angle: 0 };
  expect(casualSteer(me, [{ x: 80, y: 5 }], null, { attentive: true, bold: false })).toBe(-1.4);
  expect(casualSteer(me, [{ x: 80, y: 5 }], null, { attentive: false, bold: false })).toBeNull();
  expect(casualSteer(me, [], player, { attentive: false, bold: true })).toBeGreaterThan(1);
  const minds = Array.from({ length: 400 }, (_, i) => botMind(`bot-${i}`, 0));
  expect(minds.filter((m) => m.attentive).length).toBeGreaterThan(140);
  expect(minds.filter((m) => m.bold).length).toBeLessThan(140);
});
