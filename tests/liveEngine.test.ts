import { describe, expect, test } from "bun:test";
import { LiveWorld } from "../src/lib/game/liveEngine";
import { LIVE_RULES, liveBotCount } from "../src/lib/game/liveProtocol";

describe("public live arena bot fill", () => {
  test("raises the target population from 10 to 13 and fills twelve bots around one player", () => {
    const world = new LiveWorld("bot-fill-test");
    world.spawn({ id: "player-1", name: "Player", bot: false, color: "#22c55e", glow: "#a3e635", avatar: "", effect: "none" });
    world.fillBots();

    const bots = [...world.snakes.values()].filter((snake) => snake.bot);
    expect(LIVE_RULES.fillTarget).toBe(13);
    expect(liveBotCount(1)).toBe(12);
    expect(world.snakes.size).toBe(13);
    expect(bots).toHaveLength(12);
    expect([...world.brains.values()].filter((brain) => brain.smart)).toHaveLength(6);
  });

  test("mixes regular, big, and bigger bot bodies, then yields space to a real joiner", () => {
    const world = new LiveWorld("bot-size-test");
    world.spawn({ id: "player-1", name: "Player", bot: false, color: "#22c55e", glow: "#a3e635", avatar: "", effect: "none" });
    world.fillBots();

    const bots = [...world.snakes.values()].filter((snake) => snake.bot);
    expect(bots.filter((bot) => bot.length === LIVE_RULES.startLength)).toHaveLength(8);
    expect(bots.filter((bot) => bot.length === LIVE_RULES.bigBotLength)).toHaveLength(2);
    expect(bots.filter((bot) => bot.length === LIVE_RULES.biggerBotLength)).toHaveLength(2);

    world.spawn({ id: "player-2", name: "Player 2", bot: false, color: "#22c55e", glow: "#a3e635", avatar: "", effect: "none" });
    world.fillBots();
    expect([...world.snakes.values()].filter((snake) => snake.bot)).toHaveLength(11);
    expect(world.snakes.size).toBe(13);
  });
});