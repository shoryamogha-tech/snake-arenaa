/** Cosmetic event effects. It only watches snakes; it never changes gameplay state. */
type Point = { x: number; y: number };
type Fx = { kind: "ring" | "burst" | "text"; x: number; y: number; color: string; text: string; born: number; life: number };
const MAX_EFFECTS = 40;

export function createArenaFx(reducedMotion = false) {
  const effects: Fx[] = [];
  const seen = new Map<string, Point & { score: number; alive: boolean; color: string }>();
  const add = (kind: Fx["kind"], at: Point, color: string, now: number, text = "") => {
    if (effects.length >= MAX_EFFECTS) effects.shift();
    effects.push({ kind, x: at.x, y: at.y, color, text, born: now, life: kind === "text" ? 700 : 500 });
  };
  return {
    effects,
    track(id: string, at: Point, score: number, alive: boolean, color: string, self: boolean, now: number) {
      const last = seen.get(id);
      seen.set(id, { x: at.x, y: at.y, score, alive, color });
      if (!last) { if (alive) add("ring", at, color, now); return; }
      // A long jump means the snake was replaced: one died and another spawned.
      const jumped = Math.hypot(at.x - last.x, at.y - last.y) > 250;
      if (last.alive && (!alive || jumped)) add("burst", last, last.color, now);
      if (alive && (!last.alive || jumped)) add("ring", at, color, now);
      if (self && alive && !jumped && score > last.score) {
        add("ring", at, "#fde047", now, "eat");
        const gain = Math.round((score - last.score) * 10) / 10;
        add("text", at, "#fde047", now, `+${gain}`);
      }
    },
    draw(ctx: CanvasRenderingContext2D, project: (x: number, y: number) => Point, now: number) {
      for (let i = effects.length - 1; i >= 0; i--) {
        const e = effects[i]!;
        const t = Math.max(0, (now - e.born) / e.life);
        if (t >= 1) { effects.splice(i, 1); continue; }
        const p = project(e.x, e.y);
        const move = reducedMotion ? 0 : 1 - (1 - t) * (1 - t);
        ctx.globalAlpha = 1 - t;
        if (e.kind === "text") {
          ctx.font = "900 15px system-ui";
          ctx.textAlign = "center";
          ctx.lineWidth = 3;
          ctx.strokeStyle = "rgba(0,0,0,0.6)";
          ctx.strokeText(e.text, p.x, p.y - 24 - move * 26);
          ctx.fillStyle = e.color;
          ctx.fillText(e.text, p.x, p.y - 24 - move * 26);
        } else if (e.kind === "ring") {
          const eating = e.text === "eat";
          ctx.strokeStyle = e.color;
          ctx.lineWidth = eating ? 2 : 4;
          ctx.beginPath();
          ctx.arc(p.x, p.y, (eating ? 10 : 14) + move * (eating ? 16 : 44), 0, Math.PI * 2);
          ctx.stroke();
        } else {
          ctx.fillStyle = e.color;
          for (let k = 0; k < 10; k++) {
            const a = (k / 10) * Math.PI * 2, d = 8 + move * 55;
            ctx.beginPath();
            ctx.arc(p.x + Math.cos(a) * d, p.y + Math.sin(a) * d, 5 * (1 - t) + 1, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }
      ctx.globalAlpha = 1;
    },
  };
}
