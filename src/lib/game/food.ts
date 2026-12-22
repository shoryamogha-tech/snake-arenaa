export type FoodKind = "iceCream" | "burger" | "pizza" | "mass";

export type ArenaFood = {
  x: number;
  y: number;
  r: number;
  color: string;
  value: number;
  kind: FoodKind;
};

export const FOOD_RULES = {
  iceCream: { probability: 0.7, value: 1.5, radius: 6 },
  burger: { probability: 0.25, value: 7.5, radius: 9 },
  pizza: { probability: 0.05, value: 22.5, radius: 11 },
} as const;

export const MAGNET_DURATION_MS = 10_000;
export const MAGNET_RADIUS = 180;

/** Render-only attraction: never changes food positions, pickup ranges or rewards. */
export function foodMouthPosition(
  food: { x: number; y: number; r: number },
  snake: { x: number; y: number; angle: number; alive: boolean },
) {
  const dx = food.x - snake.x, dy = food.y - snake.y;
  if (!snake.alive || dx * dx + dy * dy >= 10_000) return { x: food.x, y: food.y };
  const distance = Math.hypot(dx, dy);
  const progress = Math.max(0, Math.min(1, (100 - distance) / (100 - food.r - 12)));
  const blend = progress * progress * (3 - 2 * progress);
  const mouthX = snake.x + Math.cos(snake.angle) * 12;
  const mouthY = snake.y + Math.sin(snake.angle) * 12;
  return { x: food.x + (mouthX - food.x) * blend, y: food.y + (mouthY - food.y) * blend };
}

export function foodEatingSound(kind: FoodKind): "eat" | "bigEat" {
  return kind === "iceCream" ? "eat" : "bigEat";
}
/** Every initial food and replacement gets an independent random arena point. */
export function createRandomFoodSpawner(point: () => { x: number; y: number }, random = Math.random) {
  return () => createArenaFood(point(), random());
}

export function pickFoodKind(roll: number): Exclude<FoodKind, "mass"> {
  if (roll < FOOD_RULES.iceCream.probability) return "iceCream";
  if (roll < FOOD_RULES.iceCream.probability + FOOD_RULES.burger.probability) return "burger";
  return "pizza";
}

export function createArenaFood(
  point: { x: number; y: number },
  roll = Math.random(),
): ArenaFood {
  const kind = pickFoodKind(roll);
  const rule = FOOD_RULES[kind];
  return {
    ...point,
    kind,
    r: rule.radius,
    value: rule.value,
    color: kind === "iceCream" ? "#f9a8d4" : kind === "burger" ? "#f59e0b" : "#ef4444",
  };
}

export function drawArenaFood(
  ctx: CanvasRenderingContext2D,
  food: ArenaFood,
  x: number,
  y: number,
) {
  if (food.kind === "mass" || typeof document === "undefined") {
    drawFoodArtwork(ctx, food, x, y);
    return;
  }
  const key = `${food.kind}:${food.color}`;
  let sprite = foodSprites.get(key);
  if (!sprite) {
    sprite = document.createElement("canvas");
    sprite.width = 96;
    sprite.height = 96;
    const spriteCtx = sprite.getContext("2d");
    if (!spriteCtx) { drawFoodArtwork(ctx, food, x, y); return; }
    spriteCtx.scale(3, 3);
    // Contrast halo and detail are baked once, not recomputed each frame.
    const halo = spriteCtx.createRadialGradient(16, 16, 3, 16, 16, 14);
    halo.addColorStop(0, "rgba(255,255,220,0.35)");
    halo.addColorStop(1, "rgba(255,255,220,0)");
    spriteCtx.fillStyle = halo;
    spriteCtx.fillRect(0, 0, 32, 32);
    spriteCtx.shadowColor = "#172b24";
    spriteCtx.shadowBlur = 2;
    drawFoodArtwork(spriteCtx, food, 16, 16);
    if (foodSprites.size >= 64) {
      const oldest = foodSprites.keys().next();
      if (!oldest.done) foodSprites.delete(oldest.value);
    }
    foodSprites.set(key, sprite);
  }
  const shadow = ctx.shadowBlur;
  ctx.shadowBlur = 0;
  ctx.drawImage(sprite, x - 16, y - 16, 32, 32);
  ctx.shadowBlur = shadow;
}

// Shared, bounded artwork cache: food appearance stays the same in every arena.
const foodSprites = new Map<string, HTMLCanvasElement>();

function drawFoodArtwork(
  ctx: CanvasRenderingContext2D,
  food: ArenaFood,
  x: number,
  y: number,
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.strokeStyle = "#57301e";
  ctx.lineWidth = 1.2;

  if (food.kind === "iceCream") {
    ctx.fillStyle = "#d97706";
    ctx.beginPath();
    ctx.moveTo(-3.8, 1);
    ctx.lineTo(3.8, 1);
    ctx.lineTo(0, 8);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = food.color;
    ctx.beginPath();
    ctx.arc(0, -1.8, 5.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#fff4dc";
    ctx.stroke();
    ctx.fillStyle = "#fff4dc";
    ctx.beginPath(); ctx.ellipse(-1.8, -3.5, 1.7, .9, -.5, 0, Math.PI * 2); ctx.fill();
  } else if (food.kind === "burger") {
    ctx.fillStyle = "#fbbf24";
    ctx.beginPath();
    ctx.arc(0, -1.8, 7.2, Math.PI, 0);
    ctx.lineTo(7.2, 0.5);
    ctx.lineTo(-7.2, 0.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#fff4dc";
    for (const [sx, sy] of [[-3, -4], [1, -5], [4, -3]]) {
      if (sx !== undefined && sy !== undefined) ctx.fillRect(sx, sy, 1.5, .8);
    }
    ctx.fillStyle = "#22c55e";
    ctx.fillRect(-7.5, 0.5, 15, 2.2);
    ctx.fillStyle = "#92400e";
    ctx.fillRect(-6.5, 2.7, 13, 3);
    ctx.fillStyle = "#fbbf24";
    ctx.beginPath();
    ctx.roundRect(-7, 5.5, 14, 3.5, 2);
    ctx.fill();
    ctx.stroke();
  } else if (food.kind === "pizza") {
    ctx.fillStyle = "#fbbf24";
    ctx.beginPath();
    ctx.moveTo(0, 8.5);
    ctx.lineTo(-7.5, -6);
    ctx.lineTo(7.5, -6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = "#b45309";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-7.5, -6);
    ctx.lineTo(7.5, -6);
    ctx.stroke();
    ctx.fillStyle = "#dc2626";
    ctx.beginPath();
    ctx.arc(-2.5, -1.5, 1.8, 0, Math.PI * 2);
    ctx.arc(2.5, 2.2, 1.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#fff4dc";
    ctx.beginPath(); ctx.arc(1, -3.5, 1, 0, Math.PI * 2); ctx.arc(-1, 3.5, .7, 0, Math.PI * 2); ctx.fill();
  } else {
    ctx.fillStyle = food.color;
    ctx.beginPath();
    ctx.arc(0, 0, food.r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}