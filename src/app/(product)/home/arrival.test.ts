// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { arriveHome } from "./arrival";

const animate = vi.fn();
const motion = (reduce: boolean) =>
  (window.matchMedia = (() => ({ matches: reduce, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia);

beforeEach(() => {
  animate.mockClear();
  motion(false);
  (HTMLElement.prototype as unknown as { animate: unknown }).animate = animate;
  document.body.innerHTML = `
    <header class="wallhead">
      <div class="ruler"><div class="ruler__in" data-at="" style="--nx: 120px"><span class="ruler__needle"></span>
        <div class="carband__in has-piece"><span class="chosen-piece"></span><button class="carband__who">All</button><button class="carband__who" aria-current="true">Car</button></div>
      </div></div>
    </header>
    <div class="wallbar"><div class="wallbar__rows">
      <div class="filters"><button class="fbtn">Engine</button><button class="fbtn">Wheels</button><button class="fbtn">Brakes</button></div>
      <div class="filters"><button class="fbtn">Sub</button></div>
    </div></div>`;
});
afterEach(() => {
  delete (HTMLElement.prototype as unknown as { animate?: unknown }).animate;
});

const moved = () => animate.mock.contexts.map((el) => (el as HTMLElement).className || (el as HTMLElement).textContent);

/** The drawing's arrival on Home (round 9, 25). */
describe("arriving on Home (round 9, 25)", () => {
  it("brings the needle in from the edge, slides the band in and deals out the categories, in that order", () => {
    arriveHome();
    expect(moved()).toEqual(["ruler__needle", "carband__who", "carband__who", "chosen-piece", "fbtn", "fbtn", "fbtn"]);
    // The needle starts 40px before the band's start: from -40 - 120.
    expect(animate.mock.calls[0][0][0]).toEqual({ translate: "-160px 0" });
    // The black under the chosen car comes in with it.
    expect(animate.mock.calls[3][1].delay).toBe(animate.mock.calls[2][1].delay);
    // The categories one after another; the second row is not dealt.
    expect(animate.mock.calls.slice(4).map((call) => call[1].delay)).toEqual([120, 154, 188]);
  });

  it("with reduce motion on, nothing moves", () => {
    motion(true);
    arriveHome();
    expect(animate).not.toHaveBeenCalled();
  });
});
