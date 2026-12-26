import { drawAvatarCharm } from "./avatarCharm";
import { drawSkinSegment } from "./skinTexture";

/** Everything needed to draw one snake. Points are in screen space, head first. */
export type SnakeLook = {
  id: string; points: { x: number; y: number }[]; radius: number; angle: number;
  color: string; glow: string; name?: string; isSelf?: boolean; flag?: string;
  avatar?: string; shield?: boolean; boosting?: boolean;
};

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
  for (let i = s.points.length - 1; i >= 0; i--) {
    const p = s.points[i]!;
    if (p.x < -r || p.y < -r || p.x > width + r || p.y > height + r) continue;
    drawSkinSegment(ctx, p.x, p.y, r * (0.85 + (1 - i / s.points.length) * 0.15), s.color, s.glow, i);
  }
  if (head.x < -160 || head.y < -160 || head.x > width + 160 || head.y > height + 160) return;
  if (s.name) {
    const label = `${s.flag ?? ""} ${s.name}`.trim();
    ctx.font = "bold 12px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const w = ctx.measureText(label).width + 12;
    const y = s.avatar ? head.y + r + 18 : head.y - r - 14;
    ctx.fillStyle = "rgba(0,0,0,0.45)";
    ctx.beginPath();
    ctx.roundRect?.(head.x - w / 2, y - 9, w, 18, 9);
    ctx.fill();
    ctx.fillStyle = s.isSelf ? "#fde047" : "#ffffff";
    ctx.fillText(label, head.x, y);
  }
  const tail = s.points[s.points.length - 1]!;
  if (s.flag && s.points.length > 4) {
    ctx.font = `${Math.round(r * 1.8)}px sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(s.flag, tail.x, tail.y);
  }
  const cos = Math.cos(s.angle), sin = Math.sin(s.angle);
  for (const side of [1, -1]) {
    const x = head.x - sin * r * 0.5 * side + cos * r * 0.4;
    const y = head.y + cos * r * 0.5 * side + sin * r * 0.4;
    ctx.fillStyle = "#fff";
    ctx.beginPath();
    ctx.arc(x, y, r * 0.35, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#000";
    ctx.beginPath();
    ctx.arc(x + cos * 1.5, y + sin * 1.5, r * 0.18, 0, Math.PI * 2);
    ctx.fill();
  }
  drawAvatarCharm(ctx, s.id, s.avatar ?? "", head.x, head.y, r, s.angle, time, s.glow);
}
