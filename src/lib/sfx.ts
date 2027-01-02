// Shared procedural sound effects (WebAudio) used by both game modes.
export type SfxKind = "eat" | "bigEat" | "kill" | "death" | "click" | "respawn";

let ctxRef: AudioContext | null = null;
let adAudioMuted = false;
let lastEatingTone = -Infinity;
import bite1 from "@/assets/sounds/bite1.mp3";
import bite2 from "@/assets/sounds/bite2.mp3";

const bites: AudioBuffer[] = [];
let bitesRequested = false, nextBite = 0;
/** The recorded crunch loads once; the synthesised tone covers until it is ready. */
function loadBites(ctx: AudioContext) {
  if (bitesRequested || typeof ctx.decodeAudioData !== "function") return;
  bitesRequested = true;
  for (const url of [bite1, bite2]) {
    void fetch(url).then((r) => r.arrayBuffer()).then((data) => ctx.decodeAudioData(data))
      .then((buffer) => void bites.push(buffer)).catch(() => undefined);
  }
}

export const EAT_SOUND_KEY = "slitherEatSound";
export const KILL_SOUND_KEY = "slitherKillSound";
let lastKillTone = -Infinity;

/** Silence procedural game audio while the native rewarded video is visible. */
export function setAdAudioMuted(muted: boolean) {
  adAudioMuted = muted;
  if (ctxRef) {
    if (muted) void ctxRef.suspend?.()?.catch(() => undefined);
    else void ctxRef.resume?.()?.catch(() => undefined);
  }
}

type Tone = {
  f1: number;
  f2: number;
  dur: number;
  type: OscillatorType;
  g: number;
  delay?: number;
};

// Each effect is one or more layered tones, so death/respawn read as events
// rather than plain beeps.
const CFG: Record<SfxKind, Tone[]> = {
  eat: [{ f1: 420, f2: 900, dur: 0.07, type: "sine", g: 0.16 }, { f1: 1250, f2: 900, dur: 0.035, type: "triangle", g: 0.05 }],
  bigEat: [{ f1: 300, f2: 760, dur: 0.12, type: "triangle", g: 0.18 }, { f1: 900, f2: 1500, dur: 0.09, type: "sine", g: 0.08 }],
  kill: [{ f1: 190, f2: 55, dur: 0.16, type: "sine", g: 0.3 }, { f1: 620, f2: 1240, dur: 0.11, type: "triangle", g: 0.12 }],
  click: [{ f1: 900, f2: 1500, dur: 0.06, type: "triangle", g: 0.12 }],
  // Death: a heavy descending swell plus a low sub-thud underneath.
  death: [
    { f1: 520, f2: 48, dur: 0.85, type: "sawtooth", g: 0.26 },
    { f1: 190, f2: 40, dur: 1.0, type: "sine", g: 0.3 },
    { f1: 1200, f2: 120, dur: 0.35, type: "triangle", g: 0.14, delay: 0.02 },
  ],
  // Respawn: bright ascending three-note arpeggio.
  respawn: [
    { f1: 400, f2: 620, dur: 0.12, type: "triangle", g: 0.18 },
    { f1: 620, f2: 880, dur: 0.14, type: "triangle", g: 0.18, delay: 0.1 },
    { f1: 880, f2: 1400, dur: 0.3, type: "sine", g: 0.22, delay: 0.22 },
  ],
};

function getCtx(): AudioContext | null {
  if (typeof window === "undefined") return null;
  let ctx = ctxRef;
  if (!ctx) {
    const AC =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    ctxRef = ctx;
  }
  if (ctx.state === "suspended") void ctx.resume();
  return ctx;
}

/** volPct: 0-100 */
export function playSfx(kind: SfxKind, volPct: number) {
  if (adAudioMuted) return;
  const vol = volPct / 100;
  if (vol <= 0) return;
  try {
    const ctx = getCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    // Cluster/magnet collection keeps audible feedback without hundreds of voices.
    if (kind === "eat" || kind === "bigEat") {
      if (localStorage.getItem(EAT_SOUND_KEY) === "off" || now - lastEatingTone < (bites.length ? 0.22 : 0.09)) return;
      lastEatingTone = now;
      loadBites(ctx);
      if (bites.length) {
        const source = ctx.createBufferSource();
        source.buffer = bites[nextBite++ % bites.length]!;
        source.playbackRate.value = 0.92 + Math.random() * 0.16;
        const gain = ctx.createGain();
        gain.gain.value = vol * (kind === "bigEat" ? 1 : 0.7);
        source.connect(gain).connect(ctx.destination);
        source.start();
        return;
      }
    }
    if (kind === "kill") {
      if (localStorage.getItem(KILL_SOUND_KEY) === "off" || now - lastKillTone < 0.2) return;
      lastKillTone = now;
    }
    // A small random pitch change keeps repeated bites from grating.
    const pitch = kind === "eat" || kind === "bigEat" || kind === "kill" ? 0.92 + Math.random() * 0.16 : 1;
    for (const t of CFG[kind]) {
      const start = now + (t.delay ?? 0);
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain).connect(ctx.destination);
      osc.type = t.type;
      osc.frequency.setValueAtTime(t.f1 * pitch, start);
      osc.frequency.exponentialRampToValueAtTime(Math.max(30, t.f2 * pitch), start + t.dur);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, t.g * vol), start + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + t.dur);
      osc.start(start);
      osc.stop(start + t.dur + 0.03);
    }
  } catch {
    /* ignore */
  }
}

/**
 * Ducks (fades out) then restores an ambience level around a dramatic moment.
 * Returns the ducked multiplier for the caller's own volume handling.
 */
export function duckFor(ms: number, onChange: (mult: number) => void) {
  onChange(0.25);
  const steps = 8;
  let i = 0;
  const iv = setInterval(() => {
    i += 1;
    onChange(0.25 + (0.75 * i) / steps);
    if (i >= steps) clearInterval(iv);
  }, Math.max(40, ms / steps));
  return () => clearInterval(iv);
}
