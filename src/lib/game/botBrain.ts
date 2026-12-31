/** Steering for the skilled 20% of bots. It only picks a direction; normal game rules still apply. */
type Point = { x: number; y: number };
export type Prey = Point & { angle: number; length: number };
export type BotView = {
  x: number; y: number; angle: number; length: number;
  centre: Point; radius: number;
  food: Iterable<Point & { value: number }>;
  bodies: Iterable<Point>;
  prey: Iterable<Prey>;
};

export const isSkilledBot = (index: number) => index % 5 === 2;
const TURNS = [0, 0.3, -0.3, 0.6, -0.6, 1, -1, 1.5, -1.5, 2.2, -2.2, 3.1];

export function smartSteer(view: BotView) {
  const bodies = [...view.bodies], food = [...view.food];
  const prey = [...view.prey];
  // Treat where nearby larger snakes are heading as solid, to avoid head-on crashes.
  for (const other of prey) {
    const distance = Math.hypot(other.x - view.x, other.y - view.y);
    if (distance > 1 && distance < 450 && other.length >= view.length * 0.9) {
      for (const ahead of [0, 70, 140]) bodies.push({ x: other.x + Math.cos(other.angle) * ahead, y: other.y + Math.sin(other.angle) * ahead });
    }
  }
  // Chase the point just ahead of a shorter snake, to cut across its path.
  let target: Point | null = null, nearest = 600;
  for (const other of prey) {
    const distance = Math.hypot(other.x - view.x, other.y - view.y);
    if (other.length < view.length * 0.9 && distance < nearest) {
      nearest = distance;
      target = { x: other.x + Math.cos(other.angle) * 110, y: other.y + Math.sin(other.angle) * 110 };
    }
  }
  // Aim at prey if there is any, otherwise at the most worthwhile food in sight.
  let goal: Point | null = target, worth = 0;
  if (!goal) {
    for (const item of food) {
      const value = item.value / (Math.hypot(item.x - view.x, item.y - view.y) + 120);
      if (value > worth) { worth = value; goal = item; }
    }
  }
  const wanted = goal ? Math.atan2(goal.y - view.y, goal.x - view.x) : view.angle;
  let best = view.angle, bestScore = -Infinity, bestDanger = 0;
  for (const angle of [wanted, ...TURNS.map((turn) => view.angle + turn)]) {
    const cos = Math.cos(angle), sin = Math.sin(angle);
    let danger = 0;
    for (const point of bodies) {
      const dx = point.x - view.x, dy = point.y - view.y;
      const along = dx * cos + dy * sin, side = Math.abs(dy * cos - dx * sin);
      if (along > -20 && along < 340 && side < 80) danger = Math.max(danger, 380 - along);
    }
    if (Math.hypot(view.x + cos * 280 - view.centre.x, view.y + sin * 280 - view.centre.y) > view.radius - 90) danger += 500;
    const score = Math.cos(angle - wanted) * 100 - danger;
    if (score > bestScore) { best = angle; bestScore = score; bestDanger = danger; }
  }
  return { angle: best, boost: Boolean(target) && nearest < 320 && bestDanger === 0 && view.length > 60 };
}
