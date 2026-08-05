// Shared procedural sound effects (WebAudio) used by both game modes.
export type SfxKind = "eat" | "bigEat" | "kill" | "death" | "click";

let ctxRef: AudioContext | null = null;

const CFG: Record<SfxKind, { f1: number; f2: number; dur: number; type: OscillatorType; g: number }> = {
  eat: { f1: 660, f2: 990, dur: 0.09, type: "square", g: 0.14 },
  bigEat: { f1: 440, f2: 1320, dur: 0.22, type: "square", g: 0.22 },
  kill: { f1: 220, f2: 880, dur: 0.32, type: "sawtooth", g: 0.26 },
  death: { f1: 380, f2: 60, dur: 0.6, type: "triangle", g: 0.3 },
  click: { f1: 900, f2: 1500, dur: 0.06, type: "triangle", g: 0.12 },
};

/** volPct: 0-100 */
export function playSfx(kind: SfxKind, volPct: number) {
  if (typeof window === "undefined") return;
  const vol = volPct / 100;
  if (vol <= 0) return;
  try {
    let ctx = ctxRef;
    if (!ctx) {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      ctx = new AC();
      ctxRef = ctx;
    }
    if (ctx.state === "suspended") void ctx.resume();
    const now = ctx.currentTime;
    const cfg = CFG[kind];
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain).connect(ctx.destination);
    osc.type = cfg.type;
    osc.frequency.setValueAtTime(cfg.f1, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, cfg.f2), now + cfg.dur);
    gain.gain.setValueAtTime(cfg.g * vol, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + cfg.dur);
    osc.start(now);
    osc.stop(now + cfg.dur + 0.02);
  } catch {
    /* ignore */
  }
}
