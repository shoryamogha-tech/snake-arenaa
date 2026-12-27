/** Cosmetic effect particles shared by every mode. */
export type Particle = {
  x: number; y: number; vx: number; vy: number;
  life: number; maxLife: number; size: number; color: string; shape: "circle" | "spark" | "star";
};
export type EffectSource = {
  segments: { x: number; y: number }[];
  angle: number; size: number; glow: string; boosting?: boolean;
};
const MAX_PARTICLES = 260;
const RAINBOW = ["#ef4444","#f97316","#fde047","#22c55e","#06b6d4","#6366f1","#a855f7"];

export function emitEffect(particles: Particle[], effectId: string, s: EffectSource, dt: number) {
  if (!s.segments.length || effectId === "none" || particles.length > MAX_PARTICLES) return;
      const h = s.segments[0]!;
      const tail = s.segments[s.segments.length - 1]!;
      const boostMul = s.boosting ? 1.4 : 1;
      // clamp dt so a long frame doesn't spawn a burst that snowballs the slowdown
      const step = Math.min(dt, 40);
      const count = Math.max(1, Math.round((step / 32) * boostMul));
      for (let i = 0; i < count; i++) {
        const seg = Math.random() < 0.35 ? tail : s.segments[Math.floor(Math.random() * s.segments.length)]!;
        const ang = Math.random() * Math.PI * 2;
        const sp = 0.4 + Math.random() * 1.6;
        let color = s.glow, size = 2 + Math.random() * 2, life = 500 + Math.random() * 400, shape: Particle["shape"] = "circle";
        if (effectId === "fire") { color = ["#fde047","#f97316","#dc2626","#7f1d1d"][Math.floor(Math.random()*4)]; size = 3 + Math.random()*3; life = 400+Math.random()*300; }
        else if (effectId === "electric") { color = Math.random()<0.5?"#67e8f9":"#e0f2fe"; size = 1 + Math.random()*2; life = 200+Math.random()*200; shape = "spark"; }
        else if (effectId === "rainbow") { color = RAINBOW[Math.floor(Math.random()*RAINBOW.length)]; size = 3+Math.random()*2; life = 700+Math.random()*400; }
        else if (effectId === "toxic") { color = ["#84cc16","#22c55e","#a3e635"][Math.floor(Math.random()*3)]; size = 3+Math.random()*3; life = 900+Math.random()*400; }
        else if (effectId === "frost") { color = ["#e0f2fe","#67e8f9","#bae6fd"][Math.floor(Math.random()*3)]; size = 2+Math.random()*2; life = 700+Math.random()*400; shape = "star"; }
        else if (effectId === "shadow") { color = ["#111827","#1f2937","#4c1d95"][Math.floor(Math.random()*3)]; size = 4+Math.random()*4; life = 900+Math.random()*400; }
        else if (effectId === "cosmic") { color = ["#a855f7","#22d3ee","#f472b6","#fde047"][Math.floor(Math.random()*4)]; size = 2+Math.random()*2; life = 900+Math.random()*500; shape = "star"; }
        else if (effectId === "sparkle") { color = ["#fde047","#ffffff","#fef3c7"][Math.floor(Math.random()*3)]; size = 2+Math.random()*2; life = 600+Math.random()*300; shape = "star"; }
        else if (effectId === "bloodmoon") { color = ["#dc2626","#991b1b","#7f1d1d","#450a0a"][Math.floor(Math.random()*4)]; size = 3+Math.random()*3; life = 800+Math.random()*400; }
        particles.push({
          x: seg.x + Math.cos(ang)*4, y: seg.y + Math.sin(ang)*4,
          vx: Math.cos(ang)*sp - (effectId === "shadow" ? 0 : Math.cos(s.angle)*0.5),
          vy: Math.sin(ang)*sp - (effectId === "shadow" ? 0 : Math.sin(s.angle)*0.5),
          life, maxLife: life, size, color, shape,
        });
        if (particles.length > MAX_PARTICLES) break;
      }
      // Aura ring around head for certain effects (thinned to 1 particle)
      if ((effectId === "fire" || effectId === "electric" || effectId === "cosmic" || effectId === "bloodmoon") && particles.length < MAX_PARTICLES) {
        const a = Math.random() * Math.PI * 2;
        const r = s.size * (1.2 + Math.random() * 0.8);
        particles.push({
          x: h.x + Math.cos(a)*r, y: h.y + Math.sin(a)*r,
          vx: Math.cos(a)*0.3, vy: Math.sin(a)*0.3,
          life: 300, maxLife: 300, size: 2 + Math.random()*2,
          color: s.glow, shape: "circle",
        });
      }
    
}

export function drawParticles(
  ctx: CanvasRenderingContext2D, particles: Particle[], dt: number,
  offX: number, offY: number, viewWidth: number, viewHeight: number,
) {
      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i]!;
        p.life -= dt;
        if (p.life <= 0) { particles.splice(i, 1); continue; }
        p.x += p.vx * (dt / 16);
        p.y += p.vy * (dt / 16);
        p.vx *= 0.96; p.vy *= 0.96;
        const alpha = Math.max(0, p.life / p.maxLife);
        const px = p.x + offX, py = p.y + offY;
        if (px < -20 || py < -20 || px > viewWidth + 20 || py > viewHeight + 20) continue;
        ctx.globalAlpha = alpha;
        ctx.fillStyle = p.color;

        if (p.shape === "star") {
          ctx.beginPath();
          for (let k = 0; k < 5; k++) {
            const a = (k / 5) * Math.PI * 2 - Math.PI/2;
            const r = k % 2 === 0 ? p.size * 1.6 : p.size * 0.7;
            const x = px + Math.cos(a) * r; const y = py + Math.sin(a) * r;
            if (k === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
          }
          ctx.closePath(); ctx.fill();
        } else if (p.shape === "spark") {
          ctx.strokeStyle = p.color; ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.moveTo(px - p.vx*2, py - p.vy*2);
          ctx.lineTo(px + p.vx*2, py + p.vy*2);
          ctx.stroke();
        } else {
          ctx.beginPath();
          ctx.arc(px, py, p.size * alpha, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.globalAlpha = 1; ctx.shadowBlur = 0;
}
