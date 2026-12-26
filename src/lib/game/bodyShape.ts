type Point = { x: number; y: number };

/** Points at an even spacing along the body, so every mode has the same solid outline. */
export function evenPoints(points: Point[], spacing: number): Point[] {
  const head = points[0];
  if (!head || !(spacing > 0)) return points;
  const out: Point[] = [head];
  let left = spacing;
  for (let i = 1; i < points.length; i++) {
    let from = points[i - 1]!;
    const to = points[i]!;
    let length = Math.hypot(to.x - from.x, to.y - from.y);
    if (length > 400) break; // never stretch a body across a teleport
    while (length >= left) {
      const k = left / length;
      from = { x: from.x + (to.x - from.x) * k, y: from.y + (to.y - from.y) * k };
      out.push(from);
      length -= left;
      left = spacing;
    }
    left -= length;
  }
  out.push(points[points.length - 1]!);
  return out;
}

/** Glides a remote body toward its latest network position instead of jumping to it. */
export function easeBody(shown: Point[] | undefined, target: Point[], elapsedMs: number): Point[] {
  const head = target[0];
  if (!shown?.[0] || !head || Math.hypot(head.x - shown[0].x, head.y - shown[0].y) > 250) return target.map((p) => ({ ...p }));
  const k = 1 - Math.exp(-elapsedMs / 60);
  return target.map((p, i) => {
    const from = shown[i] ?? p;
    return { x: from.x + (p.x - from.x) * k, y: from.y + (p.y - from.y) * k };
  });
}
