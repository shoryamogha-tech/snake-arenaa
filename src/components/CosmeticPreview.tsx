import { useEffect, useRef } from "react";
import { drawSkinSegment } from "@/lib/game/skinTexture";
import { drawAvatarCharm } from "@/lib/game/avatarCharm";

export function CosmeticPreview({ colors, label, selected = false, avatar = "", effect = "none" }: {
  colors: [string, string]; label: string; selected?: boolean; avatar?: string; effect?: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let frame = 0;
    // Draw at the screen's real resolution so the preview stays sharp.
    const sharp = Math.min(window.devicePixelRatio || 1, 3) * 2;
    canvas.width = 240 * sharp;
    canvas.height = 100 * sharp;
    const paint = (time = 0) => {
      ctx.setTransform(sharp, 0, 0, sharp, 0, 0);
      ctx.clearRect(0, 0, 240, 100);
      const phase = selected && !reduced ? time / 900 : 0;
      const baseline = avatar ? 66 : 50;
      if (effect !== "none") {
        ctx.fillStyle = colors[1];
        for (let i = 0; i < 15; i++) {
          ctx.globalAlpha = .25 + (i % 3) * .2;
          const x = 22 + i * 12, y = baseline + Math.sin(i * .8 + phase * 2) * 29;
          ctx.beginPath(); ctx.arc(x, y, 1.5 + i % 3, 0, Math.PI * 2); ctx.fill();
        }
        ctx.globalAlpha = 1;
      }
      for (let i = 35; i >= 0; i--) {
        drawSkinSegment(ctx, 202 - i * 4.7, baseline + Math.sin(i * 0.13 + phase) * 14,
          13 - i * 0.05, colors[0], colors[1], i);
      }
      const y = baseline + Math.sin(phase) * 14;
      const tokens = getComputedStyle(document.documentElement);
      ctx.fillStyle = tokens.getPropertyValue("--texture-highlight").trim();
      for (const ey of [y - 6, y + 6]) {
        ctx.beginPath(); ctx.arc(207, ey, 4.5, 0, Math.PI * 2); ctx.fill();
      }
      ctx.fillStyle = tokens.getPropertyValue("--texture-shade").trim();
      for (const ey of [y - 6, y + 6]) {
        ctx.beginPath(); ctx.arc(209, ey, 2.5, 0, Math.PI * 2); ctx.fill();
      }
      drawAvatarCharm(ctx, "preview", avatar, 202, y, 13, Math.cos(phase) * .25, reduced ? 0 : time, colors[1]);
      if (selected && !reduced) frame = requestAnimationFrame(paint);
    };
    paint();
    return () => cancelAnimationFrame(frame);
  }, [colors[0], colors[1], selected, avatar, effect]);
  return <canvas ref={canvasRef} width={240} height={100} role="img" aria-label={`${label} snake preview`} className="cosmetic-preview" />;
}