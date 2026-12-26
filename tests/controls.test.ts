import { describe, expect, test } from "bun:test";
import { createTouchStick } from "../src/lib/game/touchStick";
import { createRenderQuality } from "../src/lib/game/renderQuality";

const finger = (identifier: number, clientX: number, clientY: number) => ({ identifier, clientX, clientY });
function setup() {
  const state = { steer: null as { x: number; y: number } | null, mouse: { x: 0, y: 0 } as { x: number; y: number } | null, boost: false };
  return { state, stick: createTouchStick(() => state, () => ({ base: null, knob: null })) };
}

describe("touch stick", () => {
  test("ignores jitter, steers, and follows a long drag", () => {
    const { state, stick } = setup();
    stick.start([finger(1, 100, 100)]);
    expect(state.mouse).toBeNull();
    stick.move([finger(1, 104, 100)]);
    expect(state.steer).toBeNull();
    stick.move([finger(1, 300, 100)]);
    expect(state.steer).toEqual({ x: 60, y: 0 });
    stick.move([finger(1, 220, 100)]); // a short swipe back reverses
    expect(state.steer!.x).toBeLessThan(0);
  });
  test("a second finger boosts until that finger lifts", () => {
    const { state, stick } = setup();
    stick.start([finger(1, 0, 0)]);
    stick.start([finger(2, 50, 50)]);
    expect(state.boost).toBe(true);
    stick.end([finger(1, 0, 0)]);
    expect([state.steer, state.boost]).toEqual([null, true]);
    stick.end([finger(2, 50, 50)]);
    expect(state.boost).toBe(false);
  });
});

describe("render quality", () => {
  const run = (quality: ReturnType<typeof createRenderQuality>, ms: number) => { for (let i = 0; i < 90; i++) quality.sample(ms); };
  test("steps down only when frames are slow", () => {
    const quality = createRenderQuality();
    run(quality, 16.7);
    expect(quality.scale).toBe(1.25);
    run(quality, 40); run(quality, 40); run(quality, 40);
    expect(quality.scale).toBe(0.8);
  });
});
