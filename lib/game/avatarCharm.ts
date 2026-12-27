type Offset = { x: number; y: number; time: number };
const swings = new WeakMap<CanvasRenderingContext2D, Map<string, { angle: number; swing: number; time: number }>>();

/** Balloon-like response: swings outward in turns and settles when moving straight. */
export function turnSwing(last: { angle: number; swing: number; time: number } | undefined, angle: number, time: number) {
  if (!last || time - last.time > 250 || time <= last.time) return { angle, swing: 0, time };
  const turn = Math.atan2(Math.sin(angle - last.angle), Math.cos(angle - last.angle));
  const target = Math.max(-1, Math.min(1, (turn / (time - last.time)) * 180));
  return { angle, swing: last.swing + (target - last.swing) * (1 - Math.exp(-(time - last.time) / 120)), time };
}

const motion = new WeakMap<CanvasRenderingContext2D, Map<string, Offset>>();

/** A short tether that trails steering without touching the snake's collision body. */
export function charmOffset(radius: number, angle: number, time: number) {
  const sway = Math.sin(time / 380) * radius * .22;
  return { x: -Math.cos(angle) * radius * 1.25 + sway,
    y: -radius * 2.9 - Math.sin(angle) * radius * .55 + Math.cos(time / 510) * radius * .12 };
}

export function smoothCharm(previous: Offset | undefined, target: { x: number; y: number }, time: number): Offset {
  if (!previous || time - previous.time > 250 || time < previous.time) return { ...target, time };
  const blend = 1 - Math.exp(-Math.max(0, time - previous.time) / 110);
  return { x: previous.x + (target.x - previous.x) * blend,
    y: previous.y + (target.y - previous.y) * blend, time };
}

export function drawAvatarCharm(ctx: CanvasRenderingContext2D, key: string, avatar: string,
  x: number, y: number, radius: number, angle: number, time: number, accent: string, boosting = false) {
  if (!avatar) return;
  let states = motion.get(ctx);
  if (!states) { states = new Map(); motion.set(ctx, states); }
  const offset = smoothCharm(states.get(key), charmOffset(radius, angle, time), time);
  if (!states.has(key) && states.size >= 128) {
    const oldest = states.keys().next();
    if (!oldest.done) states.delete(oldest.value);
  }
  states.set(key, offset);
  let turns = swings.get(ctx);
  if (!turns) { turns = new Map(); swings.set(ctx, turns); }
  const turn = turnSwing(turns.get(key), angle, time);
  turns.set(key, turn);
  // Float up and down, faster while boosting; trail further back at speed; swing out in turns.
  const bob = Math.sin(time / (boosting ? 130 : 260)) * radius * .3;
  const drag = boosting ? radius * 1.1 : 0;
  const ax = x + offset.x - Math.cos(angle) * drag + Math.sin(angle) * turn.swing * radius * 1.4;
  const ay = y + offset.y - Math.sin(angle) * drag * .5 + bob - Math.cos(angle) * turn.swing * radius * .6;
  ctx.save();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = "rgba(10,23,37,.75)"; ctx.lineWidth = 2.8;
  ctx.beginPath(); ctx.moveTo(x, y - radius * .6);
  ctx.quadraticCurveTo(x + (ax - x) * .3, y - radius * 1.5, ax, ay + radius * .85); ctx.stroke();
  ctx.strokeStyle = "rgba(255,244,215,.92)"; ctx.lineWidth = 1.1; ctx.stroke();
  ctx.fillStyle = accent; ctx.beginPath(); ctx.arc(x, y - radius * .6, 2, 0, Math.PI * 2); ctx.fill();
  ctx.font = `${Math.round(radius * 2.2)}px system-ui`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
  // Lean into turns, following the same smoothed position so it never shakes.
  const lean = Math.max(-0.28, Math.min(0.28, (offset.x - charmOffset(radius, angle, time).x) / (radius * 2)));
  ctx.translate(ax, ay);
  ctx.rotate(lean + Math.cos(angle) * 0.08 + turn.swing * 0.35);
  ctx.fillText(avatar, 0, 0);
  ctx.restore();
}