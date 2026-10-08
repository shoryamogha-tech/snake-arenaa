import { z } from "zod";

export const ONLINE_RULES = { capacity: 12, fillTarget: 10, leaderboardSize: 10, radius: 1780, viewScale: 1.82 } as const;
const snakeSchema = z.object({
  id: z.string(), name: z.string(), color: z.string(), bot: z.boolean(), alive: z.boolean(),
  x: z.number(), y: z.number(), angle: z.number(), score: z.number(), kills: z.number(), shield: z.number(),
  segments: z.array(z.tuple([z.number(), z.number()])),
});
const foodSchema = z.object({ x: z.number(), y: z.number(), kind: z.enum(["iceCream", "burger", "pizza"]), value: z.number() });
export const onlineSnapshotSchema = z.object({
  playerId: z.string(), roomId: z.string(), serverTime: z.number(),
  token: z.string().optional(),
  state: z.object({ snakes: z.array(snakeSchema), food: z.array(foodSchema) }),
  leaderboard: z.array(snakeSchema.pick({ id: true, name: true, score: true, kills: true, bot: true, alive: true })).optional(),
});
export type OnlineSnapshot = z.infer<typeof onlineSnapshotSchema>;
export type OnlineSnake = z.infer<typeof snakeSchema>;
export function topOnlinePlayers(snakes: OnlineSnake[]) {
  return [...snakes].sort((a, b) => b.score - a.score || b.kills - a.kills || a.id.localeCompare(b.id)).slice(0, ONLINE_RULES.leaderboardSize);
}
export function fillerBotCount(humans: number) { return Math.max(0, ONLINE_RULES.fillTarget - humans); }