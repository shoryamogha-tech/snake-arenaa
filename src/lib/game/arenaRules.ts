/** Enlarge playable space without changing camera scale or movement speed. */
export const ARENA_SIZE_MULTIPLIER = 1.3;
export function largerArenaSize(previousSize: number) {
  return Math.round(previousSize * ARENA_SIZE_MULTIPLIER);
}

/** Width and height of every playground were doubled again on top of that. */
export const ARENA_SCALE = 2;

export const BOT_BODY_LENGTHS = { standard: 30, big: 90, bigger: 150 } as const;
export type BotTraits = { veryEasy: boolean; startLength: number };

/** One in four bots is deliberately forgiving; the others keep their strategy. */
export function botTraits(index: number): BotTraits {
  if (!Number.isInteger(index) || index < 0) return { veryEasy: false, startLength: BOT_BODY_LENGTHS.standard };
  return {
    veryEasy: index % 4 === 1,
    startLength: index % 10 === 0 ? BOT_BODY_LENGTHS.bigger : index % 4 === 0 ? BOT_BODY_LENGTHS.big : BOT_BODY_LENGTHS.standard,
  };
}