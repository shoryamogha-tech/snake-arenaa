import { z } from "zod";
import { BOT_BODY_LENGTHS, botTraits, largerArenaSize, ARENA_SCALE } from "./arenaRules";

export const LIVE_RULES = {
  capacity: 12, fillTarget: 13, minimumPlayers: 2, queueTimeoutMs: 3000,
  tickMs: 20, snapshotMs: 100, reconnectMs: 15000, idleRoomMs: 30000,
  radius: largerArenaSize(5000) * ARENA_SCALE, foodCount: 1280, speed: 180, boostSpeed: 336,
  turnRate: 7.2, segmentSpacing: 6, startLength: 30, maxLength: 500,
  shieldSeconds: 3, viewScale: 1.82, bigBotLength: BOT_BODY_LENGTHS.big, biggerBotLength: BOT_BODY_LENGTHS.bigger,
} as const;
export const difficultySchema = z.enum(["EASY", "NORMAL", "HARD"]);
export type Difficulty = z.infer<typeof difficultySchema>;
export const cosmeticsSchema = z.object({
  color: z.string().regex(/^#[\da-f]{6}$/i), glow: z.string().regex(/^#[\da-f]{6}$/i),
  // A country flag (or the default skin's snake); anything else is dropped, not rejected.
  flag: z.string().regex(/^(?:\p{Regional_Indicator}{2}|🐍)?$/u).default("").catch(""),
  level: z.number().int().min(0).max(50).default(0).catch(0),
  avatar: z.string().max(12).default(""), effect: z.string().max(40).default("none"),
});
export const clientMessageSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("join"), name: z.string().trim().min(1).max(16), cosmetics: cosmeticsSchema,
    profileKey: z.string().min(32).max(160), resume: z.string().length(64).optional() }).strict(),
  z.object({ type: z.literal("input"), seq: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
    heading: z.number().finite().min(-Math.PI).max(Math.PI), boost: z.boolean() }).strict(),
  z.object({ type: z.literal("respawn") }).strict(),
  z.object({ type: z.literal("leave") }).strict(),
  z.object({ type: z.literal("pong") }).strict(),
]);
export type ClientMessage = z.infer<typeof clientMessageSchema>;
export type Point = [number, number];
export type LiveFood = { id: string; x: number; y: number; kind: "iceCream" | "burger" | "pizza"; value: number };
export type LivePower = { id: string; x: number; y: number; kind: "speed" | "magnet" | "shield" };
export type LivePose = {
  id: string; name: string; bot: boolean; difficulty?: Difficulty; connected: boolean;
  color: string; glow: string; flag?: string; level?: number; avatar: string; effect: string;
  alive: boolean; x: number; y: number; angle: number; boosting: boolean;
  score: number; kills: number; length: number; shield: number; generation: number;
  powers: { speed: number; magnet: number; shield: number }; ack: number;
};
export type LiveSnake = LivePose & { segments: Point[] };
export type LiveSnapshot = { roomId: string; tick: number; serverTime: number; snakes: LiveSnake[]; food: LiveFood[]; powers: LivePower[] };
export type LiveResult = { id: string; receipt: string; score: number; kills: number; length: number; coins: number; xp: number };
export type ServerMessage =
  | { type: "welcome"; token: string; playerId: string }
  | { type: "queue"; deadline: number }
  | { type: "snapshot"; state: LiveSnapshot }
  | { type: "delta"; roomId: string; tick: number; serverTime: number;
      snakes: (LivePose & { trail: Point[] })[]; removed: string[];
      food: LiveFood[]; eaten: string[]; powers: LivePower[] }
  | { type: "result"; result: LiveResult }
  | { type: "error"; code: "EXPIRED" | "FULL" | "INVALID" | "UNAVAILABLE" }
  | { type: "ping" };

export function normalizeAngle(angle: number) { return Math.atan2(Math.sin(angle), Math.cos(angle)); }
export function turnTowards(angle: number, target: number, dt: number, rate: number = LIVE_RULES.turnRate) {
  const difference = normalizeAngle(target - angle);
  return normalizeAngle(angle + Math.max(-rate * dt, Math.min(rate * dt, difference)));
}
export function liveBotCount(humans: number) { // Twice the fill when short of players; every joiner frees two seats until the match is real.
  return Math.max(0, LIVE_RULES.fillTarget - Math.max(0, humans)) * 2; }
export function liveBotIsSmart(index: number) { return Number.isInteger(index) && index >= 0 && index % 2 === 0; }
export function liveBotStartLength(index: number) {
  return botTraits(index).startLength;
}
export function applyLiveDelta(state: LiveSnapshot, message: Extract<ServerMessage, { type: "delta" }>): LiveSnapshot | null {
  if (message.roomId !== state.roomId || message.tick <= state.tick) return null;
  const old = new Map(state.snakes.map(s => [s.id, s]));
  const snakes: LiveSnake[] = [];
  for (const pose of message.snakes) {
    const before = old.get(pose.id);
    // A spawn or new participant arrives in a full keyframe, never invent a body.
    if (!before || before.generation !== pose.generation) return null;
    const { trail, ...metadata } = pose;
    snakes.push({ ...metadata, segments: [...trail].reverse().concat(before.segments).slice(0, pose.length) });
  }
  const removed = new Set(message.eaten);
  return { roomId: state.roomId, tick: message.tick, serverTime: message.serverTime, snakes,
    food: state.food.filter(f => !removed.has(f.id)).concat(message.food), powers: message.powers };
}