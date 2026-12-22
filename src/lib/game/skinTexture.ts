/** Bounded, pre-rendered satin textures shared by both arenas and the shop. */
const textures = new Map<string, HTMLCanvasElement>();
const TEXTURE_SIZE = 64;
const MAX_TEXTURES = 128;
let lighting: { highlight: string; shade: string } | undefined;

function textureFor(color: string): HTMLCanvasElement | undefined {
  const cached = textures.get(color);
  if (cached) return cached;
  if (typeof document === "undefined") return;
  const canvas = document.createElement("canvas");
  canvas.width = TEXTURE_SIZE;
  canvas.height = TEXTURE_SIZE;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  if (!lighting) {
    const tokens = getComputedStyle(document.documentElement);
    lighting = {
      highlight: tokens.getPropertyValue("--texture-highlight").trim(),
      shade: tokens.getPropertyValue("--texture-shade").trim(),
    };
  }
  const r = TEXTURE_SIZE / 2 - 2;
  ctx.beginPath();
  ctx.arc(32, 32, r, 0, Math.PI * 2);
  ctx.clip();
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, TEXTURE_SIZE, TEXTURE_SIZE);
  const shade = ctx.createRadialGradient(24, 20, 3, 32, 32, 34);
  shade.addColorStop(0, "transparent");
  shade.addColorStop(0.55, "transparent");
  shade.addColorStop(1, lighting.shade);
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, TEXTURE_SIZE, TEXTURE_SIZE);
  const sheen = ctx.createRadialGradient(23, 17, 0, 27, 24, 29);
  sheen.addColorStop(0, lighting.highlight);
  sheen.addColorStop(0.8, "transparent");
  ctx.fillStyle = sheen;
  ctx.fillRect(0, 0, TEXTURE_SIZE, TEXTURE_SIZE);
  // Fine overlapping scales are baked once, never generated during gameplay.
  ctx.strokeStyle = lighting.highlight;
  ctx.globalAlpha = .35;
  ctx.lineWidth = 1.2;
  ctx.beginPath(); ctx.arc(32, 32, r - 1, Math.PI * 1.05, Math.PI * 1.85); ctx.stroke();
  ctx.strokeStyle = lighting.highlight;
  ctx.globalAlpha = 0.16;
  ctx.lineWidth = 0.8;
  for (let y = 8; y < 64; y += 9) {
    for (let x = (y % 2) * 5; x < 68; x += 10) {
      ctx.beginPath();
      ctx.arc(x, y, 5, 0.15, Math.PI - 0.15);
      ctx.stroke();
    }
  }
  if (textures.size >= MAX_TEXTURES) {
    const oldest = textures.keys().next();
    if (!oldest.done) textures.delete(oldest.value);
  }
  textures.set(color, canvas);
  return canvas;
}

export function drawSkinSegment(
  ctx: CanvasRenderingContext2D, x: number, y: number, radius: number,
  primary: string, secondary: string, index: number,
) {
  const color = Math.floor(index / 6) % 2 === 0 ? primary : secondary;
  const texture = textureFor(color);
  if (texture) {
    ctx.drawImage(texture, x - radius, y - radius, radius * 2, radius * 2);
  } else {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
  }
}