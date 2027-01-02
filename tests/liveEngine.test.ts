import { describe, expect, test } from "bun:test";
import { LiveWorld } from "../src/lib/game/liveEngine";
import { LIVE_RULES, liveBotCount } from "../src/lib/game/liveProtocol";

describe("public live arena bot fill", () => {
  test("doubles the bot fill to twenty-four around one player", () => {
    const world = new LiveWorld("bot-fill-test");
    world.spawn({ id: "player-1", name: "Player", bot: false, color: "#22c55e", glow: "#a3e635", avatar: "", effect: "none" });
    world.fillBots();

    const bots = [...world.snakes.values()].filter((snake) => snake.bot);
    expect(LIVE_RULES.fillTarget).toBe(13);
    expect(liveBotCount(1)).toBe(24);
    expect(world.snakes.size).toBe(25);
    expect(bots).toHaveLength(24);
    expect([...world.brains.values()].filter((brain) => brain.smart)).toHaveLength(12);
  });

  test("mixes regular, big, and bigger bot bodies, then yields space to a real joiner", () => {
    const world = new LiveWorld("bot-size-test");
    world.spawn({ id: "player-1", name: "Player", bot: false, color: "#22c55e", glow: "#a3e635", avatar: "", effect: "none" });
    world.fillBots();

    const bots = [...world.snakes.values()].filter((snake) => snake.bot);
    expect(bots.filter((bot) => bot.length === LIVE_RULES.startLength)).toHaveLength(11);
    expect(bots.filter((bot) => bot.length === LIVE_RULES.bigBotLength)).toHaveLength(6);
    expect(bots.filter((bot) => bot.length === LIVE_RULES.biggerBotLength)).toHaveLength(4);
    expect(bots.filter((bot) => bot.length === 260)).toHaveLength(3);

    world.spawn({ id: "player-2", name: "Player 2", bot: false, color: "#22c55e", glow: "#a3e635", avatar: "", effect: "none" });
    world.fillBots();
    expect([...world.snakes.values()].filter((snake) => snake.bot)).toHaveLength(22);
    expect(world.snakes.size).toBe(24);
  });

  test("runs repeated simulation ticks with finite positions and bounded snake bodies", () => {
    const world = new LiveWorld("stable-tick-test");
    world.spawn({ id: "player-1", name: "Player", bot: false, color: "#22c55e", glow: "#a3e635", avatar: "", effect: "none" });
    world.fillBots();

    for (let tick = 0; tick < 25; tick++) world.step();

    expect(world.tick).toBe(25);
    expect([...world.snakes.values()].every((snake) => Number.isFinite(snake.x) && Number.isFinite(snake.y))).toBe(true);
    expect([...world.snakes.values()].every((snake) => snake.segments.length <= snake.length)).toBe(true);
  });

  test("very-easy bots react slowly and never boost, while the other bots remain mixed", () => {
    const world = new LiveWorld("easy-bot-test");
    world.spawn({ id: "human", name: "Player", bot: false, color: "#22c55e", glow: "#a3e635", avatar: "", effect: "none" });
    world.fillBots();
    world.step();
    const easy = [...world.brains.values()].filter(brain => brain.veryEasy);
    expect(easy).toHaveLength(21);
    expect(easy.every(brain => !brain.boost && brain.nextThink > world.time + .2)).toBe(true); // alert spells react sooner
    expect([...world.brains.values()].filter(brain => !brain.veryEasy)).toHaveLength(3);
  });

  test("respawning bots preserve their easier strategy and large body size", () => {
    const world = new LiveWorld("respawn-traits-test");
    const bot = world.spawn({ id: "easy-bot", name: "Arena Bot", bot: true, difficulty: "EASY", veryEasy: true,
      startLength: LIVE_RULES.biggerBotLength, color: "#22c55e", glow: "#a3e635", avatar: "", effect: "none" });
    bot.alive = false;
    world.step();
    expect(world.snakes.get(bot.id)?.alive).toBe(true);
    expect(world.snakes.get(bot.id)?.length).toBe(150);
    expect(world.brains.get(bot.id)?.veryEasy).toBe(true);
  });

  test("giant bot bodies start entirely inside the larger arena", () => {
    const world = new LiveWorld("giant-spawn-test", () => .99);
    const bot = world.spawn({ id: "giant-bot", name: "Arena Bot", bot: true,
      startLength: 150, color: "#22c55e", glow: "#a3e635", avatar: "", effect: "none" });
    expect(bot.segments).toHaveLength(150);
    expect(bot.segments.every(([x, y]) => Math.hypot(x, y) < LIVE_RULES.radius)).toBe(true);
  });
});

describe("live food and magnet collection", () => {
  test("pickup grants ten seconds, collects nearby food, and expires", () => {
    const world = new LiveWorld("magnet-test");
    const player = world.spawn({ id: "human", name: "Player", bot: false, color: "#22c55e", glow: "#a3e635", avatar: "", effect: "none" });
    player.x = 0; player.y = 0; player.angle = 0;
    world.setInput(player.id, 0, false, 1);
    world.food.clear(); world.powers = [{ id: "magnet", x: 0, y: 0, kind: "magnet" }];
    world.step();
    expect(player.powers.magnet).toBe(10);
    world.powers = [];
    world.food.clear();
    world.food.set("near", { id: "near", x: player.x + 100, y: 0, kind: "pizza", value: 22.5 });
    world.food.set("far", { id: "far", x: player.x, y: 190, kind: "burger", value: 7.5 });
    world.step();
    expect(player.score).toBe(22.5);
    expect(player.length).toBe(52.5);
    expect(world.food.has("near")).toBe(false);
    expect(world.food.has("far")).toBe(true);
    world.food.clear();
    for (let i = 0; i < 501; i++) world.step();
    expect(player.powers.magnet).toBe(0);
    expect(player.segments.length).toBe(52);
    world.food.set("expired", { id: "expired", x: player.x + 100, y: player.y, kind: "iceCream", value: 1.5 });
    world.step();
    expect(world.food.has("expired")).toBe(true);
  });
  test("every match starts with magnet pickups", () => {
    expect(new LiveWorld("pickup-test").powers.filter(p => p.kind === "magnet")).toHaveLength(4);
  });
});
