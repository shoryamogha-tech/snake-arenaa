type Point = { x: number; y: number };
export type RealPlayer = { angle: number; segments: Point[] };
export const SAFE_DISTANCE = 800;
export const SAFE_AHEAD = 1800;

/** True when a bot body placed on these points cannot surprise any real player. */
export function isSafeSpawn(body: Point[], players: RealPlayer[]) {
  return players.every(({ angle, segments }) => {
    const head = segments[0];
    if (!head) return true;
    return body.every((point) => {
      const dx = point.x - head.x, dy = point.y - head.y, distance = Math.hypot(dx, dy);
      // Keep the whole cone in front of the player clear for much further.
      if (distance < SAFE_AHEAD && dx * Math.cos(angle) + dy * Math.sin(angle) > distance * 0.6) return false;
      return segments.every((part) => Math.hypot(point.x - part.x, point.y - part.y) >= SAFE_DISTANCE);
    });
  });
}
