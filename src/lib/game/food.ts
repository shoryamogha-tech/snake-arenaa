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
  iceCream: { probability: 0.7, value: 3, radius: 12 },
  burger: { probability: 0.25, value: 15, radius: 18 },
  pizza: { probability: 0.05, value: 45, radius: 22 },
} as const;

export const MAGNET_DURATION_MS = 10_000;
export const MAGNET_RADIUS = 180;
export const FOOD_GROUP_SIZE = 8;
export const FOOD_GROUP_RADIUS = 70;

/** Centers must have GROUP_RADIUS + largest food radius of boundary clearance. */
export function groupedFoodPoint(center: { x: number; y: number }, index: number, random = Math.random) {
  const angle = (index % FOOD_GROUP_SIZE) * Math.PI * 2 / FOOD_GROUP_SIZE;
  const radius = 30 + random() * (FOOD_GROUP_RADIUS - 30);
  return { x: center.x + Math.cos(angle) * radius, y: center.y + Math.sin(angle) * radius };
}

export function createGroupedFoodSpawner(center: () => { x: number; y: number }, random = Math.random) {
  let group = { x: 0, y: 0 }, index = 0;
  return () => {
    if (index % FOOD_GROUP_SIZE === 0) group = center();
    return createArenaFood(groupedFoodPoint(group, index++, random), random());
  };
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
    sprite.width = 128;
    sprite.height = 128;
    const spriteCtx = sprite.getContext("2d");
    if (!spriteCtx) { drawFoodArtwork(ctx, food, x, y); return; }
    spriteCtx.scale(2, 2);
    spriteCtx.shadowColor = food.color;
    spriteCtx.shadowBlur = 2;
    drawFoodArtwork(spriteCtx, food, 32, 32);
    if (foodSprites.size >= 64) {
      const oldest = foodSprites.keys().next();
      if (!oldest.done) foodSprites.delete(oldest.value);
    }
    foodSprites.set(key, sprite);
  }
  const shadow = ctx.shadowBlur;
  ctx.shadowBlur = 0;
  ctx.drawImage(sprite, x - 32, y - 32, 64, 64);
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
  if (food.kind !== "mass") ctx.scale(2, 2);
  ctx.lineJoin = "round";
  ctx.lineCap = "round";

  if (food.kind === "iceCream") {
    ctx.fillStyle = "#d97706";
    ctx.beginPath();
    ctx.moveTo(-3.8, 1);
    ctx.lineTo(3.8, 1);
    ctx.lineTo(0, 8);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = food.color;
    ctx.beginPath();
    ctx.arc(0, -1.8, 5.2, 0, Math.PI * 2);
    ctx.fill();
  } else if (food.kind === "burger") {
    ctx.fillStyle = "#fbbf24";
    ctx.beginPath();
    ctx.arc(0, -1.8, 7.2, Math.PI, 0);
    ctx.lineTo(7.2, 0.5);
    ctx.lineTo(-7.2, 0.5);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#22c55e";
    ctx.fillRect(-7.5, 0.5, 15, 2.2);
    ctx.fillStyle = "#92400e";
    ctx.fillRect(-6.5, 2.7, 13, 3);
    ctx.fillStyle = "#fbbf24";
    ctx.beginPath();
    ctx.roundRect(-7, 5.5, 14, 3.5, 2);
    ctx.fill();
  } else if (food.kind === "pizza") {
    ctx.fillStyle = "#fbbf24";
    ctx.beginPath();
    ctx.moveTo(0, 8.5);
    ctx.lineTo(-7.5, -6);
    ctx.lineTo(7.5, -6);
    ctx.closePath();
    ctx.fill();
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
  } else {
    ctx.fillStyle = food.color;
    ctx.beginPath();
    ctx.arc(0, 0, food.r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}