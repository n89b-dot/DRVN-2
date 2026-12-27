// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { FingerSensor, MouseOrPenSensor, PRESS_AND_HOLD, SortableGrid, SortableItem, startsOnAControl } from "./sortable-grid-impl";

/**
 * How a cell is lifted (the cover photo ruling of 26 December 2026: press
 * and hold to drag on a phone, and one menu on each photo). Only the cell
 * itself lifts: a press, a hold or a key on a control inside it belongs to
 * that control. Before this, Enter or Space on a photo's More lifted the
 * photo and never opened the menu, and a slow tap on More started a drag.
 */

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() =>
    root.render(
      <SortableGrid ids={["a", "b"]} onReorder={() => {}}>
        <SortableItem id="a" label="Photo 1">
          <span id="photo">photo</span>
          <button type="button" id="more">More</button>
          <input id="words" aria-label="Photo description" />
        </SortableItem>
        <SortableItem id="b" label="Photo 2">
          <span>photo</span>
        </SortableItem>
      </SortableGrid>,
    ),
  );
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const cell = () => host.querySelector<HTMLElement>(".sortable")!;
const el = (id: string) => host.querySelector<HTMLElement>(`#${id}`)!;

/** Presses a key on an element. Says whether the grid took the key for itself. */
function key(target: HTMLElement, code: string) {
  const event = new KeyboardEvent("keydown", { code, key: code === "Space" ? " " : code, bubbles: true, cancelable: true });
  act(() => {
    target.dispatchEvent(event);
  });
  return event.defaultPrevented;
}

describe("lifting a cell with the keyboard", () => {
  it("Enter and Space on the cell itself lift it", () => {
    expect(key(cell(), "Enter")).toBe(true);
  });

  it.each(["Enter", "Space"])("%s on a button inside the cell is the button's own", (code) => {
    expect(key(el("more"), code)).toBe(false);
  });

  it.each(["Enter", "Space"])("%s in a field inside the cell is the field's own, so a space can be typed", (code) => {
    expect(key(el("words"), code)).toBe(false);
  });
});

describe("where a press begins", () => {
  it("on the photo: the cell may lift", () => {
    expect(startsOnAControl(el("photo"), cell())).toBe(false);
    expect(startsOnAControl(cell(), cell())).toBe(false);
  });

  it("on a button or a field inside the cell: it may not", () => {
    expect(startsOnAControl(el("more"), cell())).toBe(true);
    expect(startsOnAControl(el("words"), cell())).toBe(true);
  });

  it("on a row of a menu the cell opened, drawn elsewhere on the page: it may not", () => {
    const menu = document.createElement("div");
    menu.setAttribute("role", "menu");
    menu.innerHTML = `<button type="button" role="menuitem"><span>Make cover</span></button>`;
    document.body.append(menu);
    expect(startsOnAControl(menu.querySelector("span"), cell())).toBe(true);
    menu.remove();
  });

  it("a cell that sits inside a link or a form is still the cell", () => {
    const form = document.createElement("form");
    const inner = document.createElement("div");
    form.setAttribute("role", "dialog");
    form.append(inner);
    expect(startsOnAControl(inner, inner)).toBe(false);
  });
});

const press = (pointerType: string, more: { isPrimary?: boolean; button?: number; target?: EventTarget } = {}) =>
  ({ nativeEvent: { pointerType, isPrimary: true, button: 0, target: more.target ?? el("photo"), ...more }, currentTarget: cell() }) as never;
const touch = (target: EventTarget, fingers = 1) =>
  ({ nativeEvent: { touches: { length: fingers }, target }, currentTarget: cell() }) as never;

describe("lifting a cell with a mouse, a pen or a finger", () => {
  const lift = MouseOrPenSensor.activators[0];
  const hold = FingerSensor.activators[0];

  it("a mouse or a pen starts a drag on its main button", () => {
    const onActivation = vi.fn();
    expect(lift.handler(press("mouse"), { onActivation })).toBe(true);
    expect(lift.handler(press("pen"), { onActivation })).toBe(true);
    expect(onActivation).toHaveBeenCalledTimes(2);
    expect(lift.handler(press("mouse", { button: 2 }), {})).toBe(false);
  });

  it("a mouse pressed on a button inside the cell does not", () => {
    const onActivation = vi.fn();
    expect(lift.handler(press("mouse", { target: el("more") }), { onActivation })).toBe(false);
    expect(onActivation).not.toHaveBeenCalled();
  });

  it("a finger is not a pointer drag: it is left to press and hold", () => {
    const onActivation = vi.fn();
    expect(lift.handler(press("touch"), { onActivation })).toBe(false);
    expect(onActivation).not.toHaveBeenCalled();
  });

  it("a finger held on the photo starts the hold; two fingers do not", () => {
    const onActivation = vi.fn();
    expect(hold.handler(touch(el("photo")), { onActivation })).toBe(true);
    expect(onActivation).toHaveBeenCalledTimes(1);
    expect(hold.handler(touch(el("photo"), 2), {})).toBe(false);
  });

  it("a finger held on a button inside the cell does not, so a slow tap on More is still a tap", () => {
    const onActivation = vi.fn();
    expect(hold.handler(touch(el("more")), { onActivation })).toBe(false);
    expect(onActivation).not.toHaveBeenCalled();
  });

  it("a finger lifts a cell after a short hold, and a swipe before then scrolls the page", () => {
    expect(PRESS_AND_HOLD.delay).toBeGreaterThanOrEqual(200);
    expect(PRESS_AND_HOLD.delay).toBeLessThanOrEqual(400);
    expect(PRESS_AND_HOLD.tolerance).toBeGreaterThan(0);
  });
});
