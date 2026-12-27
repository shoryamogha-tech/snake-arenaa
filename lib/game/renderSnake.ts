import { drawAvatarCharm } from "./avatarCharm";
import { evenPoints } from "./bodyShape";
import { mouthSize, updateMouth, type Mouth } from "./eating";
import { levelName } from "../levels";
import { drawSkinSegment } from "./skinTexture";

/** Everything needed to draw one snake. Points are in screen space, head first. */
export type SnakeLook = {
  id: string; points: { x: number; y: number }[]; radius: number; angle: number;
  color: string; glow: string; name?: string; isSelf?: boolean; flag?: string;
  avatar?: string; shield?: boolean; boosting?: boolean;
  level?: number; score?: number; hungry?: boolean;
};

const mouths = new WeakMap<CanvasRenderingContext2D, Map<string, Mouth>>();

/** Head radius for arenas that size snakes by score (Online and Custom). */
export const snakeRadius = (score: number) => Math.min(22, 11 + score / 400);

export function drawSnakeModel(
  ctx: CanvasRenderingContext2D, s: SnakeLook, width: number, height: number, time: number,
) {
  const head = s.points[0];
  if (!head) return;
  const r = s.radius;
  if (s.shield) {
    ctx.strokeStyle = "rgba(56,189,248,0.7)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(head.x, head.y, r + 10, 0, Math.PI * 2);
    ctx.stroke();
  }
  if (s.isSelf) {
    // One wide translucent stroke replaces a costly shadow on every segment.
    ctx.strokeStyle = s.glow;
    ctx.globalAlpha = s.boosting ? 0.35 : 0.18;
    ctx.lineWidth = r * 2.6;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    for (let i = 0; i < s.points.length; i += 3) {
      const p = s.points[i]!;
      if (i === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    }
    ctx.stroke();
    ctx.globalAlpha = 1;
  }
  const body = evenPoints(s.points, r * 0.55);
  if (s.boosting && body.length > 4) {
    // Short fading streaks behind the tail.
    const end = body[body.length - 1]!, before = body[body.length - 4]!;
    const length = Math.hypot(end.x - before.x, end.y - before.y) || 1;
    const dx = (end.x - before.x) / length, dy = (end.y - before.y) / length;
    ctx.strokeStyle = s.glow;
    ctx.lineCap = "round";
    for (let k = -1; k <= 1; k++) {
      const x = end.x - dy * k * r * 0.6, y = end.y + dx * k * r * 0.6;
      ctx.globalAlpha = k ? 0.3 : 0.55;
      ctx.lineWidth = k ? 2 : 4;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + dx * r * (k ? 1.6 : 2.6), y + dy * r * (k ? 1.6 : 2.6));
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }
  for (let i = body.length - 1; i >= 0; i--) {
    const p = body[i]!;
    if (p.x < -r || p.y < -r || p.x > width + r || p.y > height + r) continue;
    // The last third narrows to a rounded tail.
    const taper = Math.min(1, 0.6 + ((body.length - i) / body.length) * 1.2);
    drawSkinSegment(ctx, p.x, p.y, r * taper, s.color, s.glow, i);
  }
  if (head.x < -160 || head.y < -160 || head.x > width + 160 || head.y > height + 160) return;
  if (s.name) {
    const label = `${s.flag ?? ""} ${s.name}`.trim();
    ctx.font = "bold 14px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const w = ctx.measureText(label).width + 12;
    const y = s.avatar ? head.y + r + 18 : head.y - r - 14;
    ctx.fillStyle = "rgba(0,0,0,0.75)";
    ctx.beginPath();
    ctx.roundRect?.(head.x - w / 2, y - 9, w, 18, 9);
    ctx.fill();
    ctx.fillStyle = s.isSelf ? "#fde047" : "#ffffff";
    ctx.fillText(label, head.x, y);
  }
  if (s.level) {
    ctx.font = "bold 12px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineWidth = 3;
    ctx.strokeStyle = "rgba(0,0,0,0.65)";
    const y = s.avatar ? head.y + r + 32 : head.y - r - 28;
    ctx.strokeText(levelName(s.level), head.x, y);
    ctx.fillStyle = "#a7f3d0";
    ctx.fillText(levelName(s.level), head.x, y);
  }
  const tail = s.points[s.points.length - 1]!;
  if (s.flag && s.points.length > 4) {
    ctx.font = `${Math.round(r * 1.8)}px sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(s.flag, tail.x, tail.y);
  }
  const cos = Math.cos(s.angle), sin = Math.sin(s.angle);
  let states = mouths.get(ctx);
  if (!states) mouths.set(ctx, (states = new Map()));
  const mouth = updateMouth(states.get(s.id), Boolean(s.hungry), s.score ?? 0, time);
  states.set(s.id, mouth);
  const open = mouthSize(mouth, time);
  if (open > 0.05) {
    ctx.fillStyle = "#3f0d12";
    ctx.beginPath();
    ctx.moveTo(head.x + cos * r * 0.25, head.y + sin * r * 0.25);
    ctx.arc(head.x + cos * r * 0.25, head.y + sin * r * 0.25, r * 0.95, s.angle - open * 0.75, s.angle + open * 0.75);
    ctx.fill();
  }
  for (const side of [1, -1]) {
    const x = head.x - sin * r * 0.5 * side + cos * r * 0.4;
    const y = head.y + cos * r * 0.5 * side + sin * r * 0.4;
    for (const [dx, dy, size, color] of [
      [0, 0, 0.44, "rgba(0,0,0,0.35)"], [0, 0, 0.39, "#fff"],
      [cos * r * 0.12, sin * r * 0.12, 0.22, "#111827"],
      [cos * r * 0.12 - r * 0.07, sin * r * 0.12 - r * 0.08, 0.08, "#fff"],
    ] as const) {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(x + dx, y + dy, r * size, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  drawAvatarCharm(ctx, s.id, s.avatar ?? "", head.x, head.y, r, s.angle, time, s.glow, s.boosting);
}
