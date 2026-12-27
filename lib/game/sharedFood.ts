import { createArenaFood, type ArenaFood } from "./food";

/*
 * One food field for a whole room. Every browser derives identical items from the
 * match seed; only the per-slot generation changes, and one arbiter advances it.
 */
export type FoodClaim = [index: number, generation: number];

function random(seed: string) {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  return () => {
    h = (h + 0x6d2b79f5) | 0;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createSharedFood(seed: string, count: number, centre: number, radius: number) {
  const itemAt = (index: number, generation: number): ArenaFood => {
    const next = random(`${seed}:${index}:${generation}`);
    const angle = next() * Math.PI * 2, distance = Math.sqrt(next()) * radius;
    return createArenaFood({ x: centre + Math.cos(angle) * distance, y: centre + Math.sin(angle) * distance }, next());
  };
  const generations = new Array<number>(count).fill(0);
  const items = generations.map((_, index) => itemAt(index, 0));
  const advance = (index: number, generation: number) => {
    if (!(generation > (generations[index] ?? Infinity))) return;
    generations[index] = generation;
    items[index] = itemAt(index, generation);
  };
  return {
    items, generations, itemAt, advance,
    /** Arbiter only: true for the first claim on an item, false for every later one. */
    claim(index: number, generation: number) {
      if (generations[index] !== generation) return false;
      advance(index, generation + 1);
      return true;
    },
    changed: (): FoodClaim[] => generations.flatMap((g, i): FoodClaim[] => (g ? [[i, g]] : [])),
  };
}
