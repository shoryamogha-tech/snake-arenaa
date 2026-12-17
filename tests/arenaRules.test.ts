import { describe, expect, test } from "bun:test";
import { BOT_BODY_LENGTHS, botTraits, largerArenaSize } from "../src/lib/game/arenaRules";
import { LIVE_RULES } from "../src/lib/game/liveProtocol";

describe("larger arenas and mixed bot difficulty", () => {
  test("arena dimensions grow by 30 percent without changing the camera scale", () => {
    expect(largerArenaSize(10000)).toBe(13000);
    expect(largerArenaSize(5000)).toBe(6500);
    expect(LIVE_RULES.radius).toBe(6500);
    expect(LIVE_RULES.viewScale).toBe(1.82);
  });
  test("one in four bots is very easy and the remaining bots retain their behavior", () => {
    const traits = Array.from({ length: 12 }, (_, i) => botTraits(i));
    expect(traits.filter(t => t.veryEasy)).toHaveLength(3);
    expect(traits.filter(t => !t.veryEasy)).toHaveLength(9);
  });
  test("mixes standard, larger, and giant bodies without increasing player starting length", () => {
    expect(botTraits(1).startLength).toBe(30);
    expect(botTraits(4).startLength).toBe(90);
    expect(botTraits(0).startLength).toBe(150);
    expect(botTraits(-1).startLength).toBe(BOT_BODY_LENGTHS.standard);
    expect(LIVE_RULES.startLength).toBe(30);
  });
});