import { describe, expect, test } from "bun:test";
import { advanceFixedSteps, MAX_CATCH_UP_STEPS, SIMULATION_STEP_MS } from "../src/lib/game/fixedStep";

describe("fixed-rate gameplay timing", () => {
  test("keeps movement tick counts consistent at 60 and 30 rendered frames per second", () => {
    const at60 = advanceFixedSteps(0, 1000 / 60);
    const at30 = advanceFixedSteps(0, 1000 / 30);

    expect(at60.steps).toBe(1);
    expect(at30.steps).toBe(2);
    expect(at30.remainderMs).toBeCloseTo(0, 4);
  });

  test("caps catch-up work after a long frame and leaves less than one tick queued", () => {
    const result = advanceFixedSteps(SIMULATION_STEP_MS / 2, 1000);

    expect(result.steps).toBe(MAX_CATCH_UP_STEPS);
    expect(result.remainderMs).toBeGreaterThanOrEqual(0);
    expect(result.remainderMs).toBeLessThan(SIMULATION_STEP_MS);
  });

  test("ignores invalid and negative elapsed values", () => {
    expect(advanceFixedSteps(0, Number.NaN)).toEqual({ steps: 0, remainderMs: 0 });
    expect(advanceFixedSteps(-4, -10)).toEqual({ steps: 0, remainderMs: 0 });
  });
});