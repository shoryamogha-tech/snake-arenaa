/** Touch steering shared by the arenas. It writes straight to the DOM, so finger movement never re-renders React. */
export const STICK_RADIUS = 60;
export const STICK_DEAD_ZONE = 8;

type Point = { x: number; y: number };
type Controls = { steer: Point | null; mouse: Point | null; boost: boolean };
type Finger = { identifier: number; clientX: number; clientY: number };
type Elements = { base: HTMLElement | null; knob: HTMLElement | null; hint?: HTMLElement | null };

export function createTouchStick(controls: () => Controls | null, elements: () => Elements) {
  let steerId: number | null = null;
  let base: Point = { x: 0, y: 0 };
  const boostIds = new Set<number>();

  const draw = (dx: number, dy: number) => {
    const { base: ring, knob } = elements();
    if (ring) ring.style.transform = `translate3d(${base.x}px, ${base.y}px, 0)`;
    if (knob) knob.style.transform = `translate3d(${base.x + dx}px, ${base.y + dy}px, 0)`;
  };
  const show = (visible: boolean) => {
    for (const element of Object.values(elements())) if (element) element.style.display = visible ? "block" : "none";
  };

  return {
    start(fingers: Finger[]) {
      const state = controls();
      // A finger takes over from the mouse, so lifting it keeps the current heading.
      if (state) state.mouse = null;
      for (const finger of fingers) {
        if (steerId === null) {
          steerId = finger.identifier;
          base = { x: finger.clientX, y: finger.clientY };
          show(true);
          draw(0, 0);
        } else if (finger.identifier !== steerId) {
          boostIds.add(finger.identifier);
          if (state) state.boost = true;
        }
      }
    },
    move(fingers: Finger[]) {
      const finger = fingers.find((item) => item.identifier === steerId);
      if (!finger) return;
      let dx = finger.clientX - base.x;
      let dy = finger.clientY - base.y;
      const distance = Math.hypot(dx, dy);
      if (distance > STICK_RADIUS) {
        // The ring follows the finger, so reversing direction needs only a short swipe.
        const excess = 1 - STICK_RADIUS / distance;
        base = { x: base.x + dx * excess, y: base.y + dy * excess };
        dx = finger.clientX - base.x;
        dy = finger.clientY - base.y;
      }
      draw(dx, dy);
      const state = controls();
      if (state && distance > STICK_DEAD_ZONE) state.steer = { x: dx, y: dy };
    },
    end(fingers: Finger[]) {
      const state = controls();
      for (const finger of fingers) {
        if (finger.identifier === steerId) {
          steerId = null;
          if (state) state.steer = null;
          show(false);
        } else if (boostIds.delete(finger.identifier) && state) {
          state.boost = boostIds.size > 0;
        }
      }
    },
    reset() {
      steerId = null;
      boostIds.clear();
      const state = controls();
      if (state) { state.boost = false; state.steer = null; }
      show(false);
    },
  };
}
