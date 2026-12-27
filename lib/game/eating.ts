/** Cosmetic mouth animation. It never changes what is eaten. */
type Point = { x: number; y: number };
export type Mouth = { open: number; score: number; bite: number; time: number };
const BITE_MS = 260;

export function foodAhead(items: Iterable<Point>, head: Point, angle: number, reach: number) {
  const cos = Math.cos(angle), sin = Math.sin(angle);
  for (const item of items) {
    const dx = item.x - head.x, dy = item.y - head.y;
    if (dx * dx + dy * dy < reach * reach && dx * cos + dy * sin > 0) return true;
  }
  return false;
}

/** Eases open while food is ahead; a rise in score plays one bite (magnet pickups included). */
export function updateMouth(last: Mouth | undefined, hungry: boolean, score: number, now: number): Mouth {
  if (!last || now - last.time > 500) return { open: 0, score, bite: -BITE_MS, time: now };
  const bite = score > last.score && now - last.bite >= BITE_MS ? now : last.bite;
  const k = 1 - Math.exp(-(now - last.time) / 70);
  return { open: last.open + ((hungry ? 0.7 : 0) - last.open) * k, score, bite, time: now };
}

export function mouthSize(mouth: Mouth, now: number) {
  const t = (now - mouth.bite) / BITE_MS;
  // Wide, snap shut, then a small chew.
  return t >= 0 && t < 1 ? Math.abs(Math.cos(t * Math.PI * 1.5)) * (1 - t * 0.4) : mouth.open;
}
