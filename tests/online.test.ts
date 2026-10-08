import { describe, expect, test } from "bun:test";
import { fillerBotCount, ONLINE_RULES, topOnlinePlayers, type OnlineSnake } from "../src/lib/game/online";
describe("Public online rules", () => {
  test("leaderboard shows the top ten, sorted by score then kills", () => {
    const players = Array.from({ length: 12 }, (_, i) => ({ id: String(i), score: i * 10, kills: 0 } as OnlineSnake));
    const board = topOnlinePlayers(players);
    expect(board).toHaveLength(10);
    expect(board.map(p => p.score)).toEqual([110,100,90,80,70,60,50,40,30,20]);
    expect(topOnlinePlayers([{ ...players[0], score: 100, kills: 1 }, { ...players[1], score: 100, kills: 2 }])[0]?.kills).toBe(2);
  });
  test("bots fill empty spaces and yield to real players", () => {
    expect(fillerBotCount(1)).toBe(9);
    expect(fillerBotCount(6)).toBe(4);
    expect(fillerBotCount(10)).toBe(0);
    expect(fillerBotCount(12)).toBe(0);
    expect(ONLINE_RULES.capacity).toBe(12);
  });
});