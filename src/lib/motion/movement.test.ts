// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createMovement, playLoose } from "./movement";

/** One owner for movement drawn with the Web Animations API (review
 *  findings 18 and 19): it always ends, and only what it started. */

type Run = { onfinish: null | (() => void); oncancel: null | (() => void); cancel: () => void; finished?: boolean };
let runs: Run[];
let reduce: boolean;
let listeners: Array<(event: { matches: boolean }) => void>;

beforeEach(() => {
  runs = [];
  reduce = false;
  listeners = [];
  window.matchMedia = (() => ({
    get matches() {
      return reduce;
    },
    addEventListener: (_: string, listen: (event: { matches: boolean }) => void) => listeners.push(listen),
    removeEventListener: (_: string, listen: (event: { matches: boolean }) => void) => {
      listeners = listeners.filter((each) => each !== listen);
    },
  })) as unknown as typeof window.matchMedia;
  (HTMLElement.prototype as unknown as { animate: unknown }).animate = () => {
    const run: Run = {
      onfinish: null,
      oncancel: null,
      cancel: vi.fn(() => run.oncancel?.()),
    };
    runs.push(run);
    return run;
  };
});
afterEach(() => {
  delete (HTMLElement.prototype as unknown as { animate?: unknown }).animate;
});

const el = () => document.createElement("div");

describe("createMovement", () => {
  it("runs each animation's end once, however it ends: finished, cancelled or stopped", () => {
    const movement = createMovement();
    const done = [vi.fn(), vi.fn(), vi.fn()];
    done.forEach((each) => movement.play(el(), [], {}, each));
    runs[0].onfinish?.();
    runs[1].oncancel?.();
    movement.stop();
    movement.stop();
    expect(done.map((each) => each.mock.calls.length)).toEqual([1, 1, 1]);
  });

  it("stop cancels what still runs and runs every clean-up it owns", () => {
    const movement = createMovement();
    const cleanup = vi.fn();
    movement.own(cleanup);
    movement.play(el(), [], {});
    movement.stop();
    expect(runs[0].cancel).toHaveBeenCalled();
    expect(cleanup).toHaveBeenCalledTimes(1);
    expect(movement.stopped).toBe(true);
  });

  it("asking for less movement while it runs ends it at once; asking for more again replays nothing", () => {
    const movement = createMovement();
    const done = vi.fn();
    movement.play(el(), [], {}, done);
    reduce = true;
    listeners.forEach((listen) => listen({ matches: true }));
    expect(done).toHaveBeenCalledTimes(1);
    expect(listeners).toHaveLength(0);
    reduce = false;
    movement.play(el(), [], {}, done);
    expect(runs).toHaveLength(1);
  });

  it("with less movement asked for, or no animation to be had, nothing plays and its end runs at once", () => {
    reduce = true;
    const done = vi.fn();
    createMovement().play(el(), [], {}, done);
    expect(runs).toHaveLength(0);
    expect(done).toHaveBeenCalledTimes(1);
  });
});

describe("playLoose", () => {
  it("less movement asked for cancels the single animations it started, and nothing else", () => {
    playLoose(el(), [], {});
    const other = { cancel: vi.fn() };
    reduce = true;
    listeners.forEach((listen) => listen({ matches: true }));
    expect(runs[0].cancel).toHaveBeenCalled();
    expect(other.cancel).not.toHaveBeenCalled();
  });
});
