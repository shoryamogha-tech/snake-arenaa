import { useEffect, useRef } from "react";
import { drawSkinSegment } from "@/lib/game/skinTexture";

export function CosmeticPreview({ colors, label, selected = false }: {
  colors: [string, string]; label: string; selected?: boolean;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let frame = 0;
    const paint = (time = 0) => {
      ctx.clearRect(0, 0, 240, 100);
      const phase = selected && !reduced ? time / 900 : 0;
      for (let i = 35; i >= 0; i--) {
        drawSkinSegment(ctx, 202 - i * 4.7, 50 + Math.sin(i * 0.13 + phase) * 14,
          13 - i * 0.05, colors[0], colors[1], i);
      }
      const y = 50 + Math.sin(phase) * 14;
      const tokens = getComputedStyle(document.documentElement);
      ctx.fillStyle = tokens.getPropertyValue("--texture-highlight").trim();
      for (const ey of [y - 6, y + 6]) {
        ctx.beginPath(); ctx.arc(207, ey, 4.5, 0, Math.PI * 2); ctx.fill();
      }
      ctx.fillStyle = tokens.getPropertyValue("--texture-shade").trim();
      for (const ey of [y - 6, y + 6]) {
        ctx.beginPath(); ctx.arc(209, ey, 2.5, 0, Math.PI * 2); ctx.fill();
      }
      if (selected && !reduced) frame = requestAnimationFrame(paint);
    };
    paint();
    return () => cancelAnimationFrame(frame);
  }, [colors[0], colors[1], selected]);
  return <canvas ref={canvasRef} width={240} height={100} role="img" aria-label={`${label} snake preview`} className="cosmetic-preview" />;
}