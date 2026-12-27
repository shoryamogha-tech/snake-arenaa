export const SIMULATION_STEP_MS = 1000 / 60;
export const MAX_CATCH_UP_STEPS = 5;
const MAX_FRAME_DELTA_MS = 100;

export function advanceFixedSteps(accumulatorMs: number, elapsedMs: number) {
  const safeAccumulator = Number.isFinite(accumulatorMs) ? Math.max(0, accumulatorMs) : 0;
  const safeElapsed = Number.isFinite(elapsedMs) ? Math.max(0, elapsedMs) : 0;
  const pending = safeAccumulator + Math.min(safeElapsed, MAX_FRAME_DELTA_MS);
  const availableSteps = Math.floor(pending / SIMULATION_STEP_MS);
  const steps = Math.min(availableSteps, MAX_CATCH_UP_STEPS);
  const remainderMs = Math.min(pending - steps * SIMULATION_STEP_MS, SIMULATION_STEP_MS - 0.001);
  return { steps, remainderMs };
}