/** Lowers canvas resolution on devices that cannot keep up. It never steps back up, to avoid flicker. */
const SCALES = [1.25, 1, 0.8] as const;
const SAMPLE_FRAMES = 90;
const SLOW_FRAME_MS = 22;

export function createRenderQuality() {
  let level = 0, frames = 0, total = 0;
  return {
    get scale(): number { return SCALES[level] ?? 0.8; },
    /** Returns true when the canvas should be resized. */
    sample(elapsedMs: number) {
      if (!(elapsedMs > 0) || elapsedMs > 250) return false; // tab switches are not slowness
      total += elapsedMs;
      if (++frames < SAMPLE_FRAMES) return false;
      const slow = total / frames > SLOW_FRAME_MS;
      frames = 0; total = 0;
      if (!slow || level >= SCALES.length - 1) return false;
      level++;
      return true;
    },
  };
}
