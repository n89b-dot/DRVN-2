// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";

import { MouseOrPenSensor, PRESS_AND_HOLD } from "./sortable-grid-impl";

/**
 * How a cell is lifted (the cover photo ruling of 26 December 2026: press
 * and hold to drag on a phone). A finger's press is not a pointer drag,
 * which a touch screen takes as a scroll: it waits for the hold.
 */

const press = (pointerType: string, more: { isPrimary?: boolean; button?: number } = {}) =>
  ({ nativeEvent: { pointerType, isPrimary: true, button: 0, ...more } }) as never;

describe("lifting a cell of the drag grid", () => {
  const lift = MouseOrPenSensor.activators[0];

  it("a mouse or a pen starts a drag on its main button", () => {
    const onActivation = vi.fn();
    expect(lift.handler(press("mouse"), { onActivation })).toBe(true);
    expect(lift.handler(press("pen"), { onActivation })).toBe(true);
    expect(onActivation).toHaveBeenCalledTimes(2);
    expect(lift.handler(press("mouse", { button: 2 }), {})).toBe(false);
  });

  it("a finger does not: it is left to press and hold", () => {
    const onActivation = vi.fn();
    expect(lift.handler(press("touch"), { onActivation })).toBe(false);
    expect(onActivation).not.toHaveBeenCalled();
  });

  it("a finger lifts a cell after a short hold, and a swipe before then scrolls the page", () => {
    expect(PRESS_AND_HOLD.delay).toBeGreaterThanOrEqual(200);
    expect(PRESS_AND_HOLD.delay).toBeLessThanOrEqual(400);
    expect(PRESS_AND_HOLD.tolerance).toBeGreaterThan(0);
  });
});
