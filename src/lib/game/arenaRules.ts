/** Enlarge playable space without changing camera scale or movement speed. */
export const ARENA_SIZE_MULTIPLIER = 1.3;
export function largerArenaSize(previousSize: number) {
  return Math.round(previousSize * ARENA_SIZE_MULTIPLIER);
}

/** Width and height of every playground were doubled again on top of that. */
export const ARENA_SCALE = 2;

export const BOT_BODY_LENGTHS = { standard: 30, big: 90, bigger: 150, giant: 260 } as const;
export type BotTraits = { veryEasy: boolean; startLength: number };

/** One bot in ten is a good player. The rest are slow, careless and easy to trap. */
export const isSkilledBot = (index: number) => index % 10 === 2;

/** Longer bots are also drawn and collide thicker. */
export const botScale = (length: number) => (length >= 240 ? 1.8 : length >= 140 ? 1.5 : 1.2);

export function botTraits(index: number): BotTraits {
  if (!Number.isInteger(index) || index < 0) return { veryEasy: false, startLength: BOT_BODY_LENGTHS.standard };
  const size = index % 10 === 0 ? "giant" : index % 10 === 5 || index % 10 === 8 ? "bigger"
    : index % 4 === 0 || index % 10 === 3 ? "big" : "standard";
  return { veryEasy: !isSkilledBot(index), startLength: BOT_BODY_LENGTHS[size] };
}
