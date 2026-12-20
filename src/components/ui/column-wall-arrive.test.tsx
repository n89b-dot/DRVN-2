// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ColumnWall, forgetNarrowing } from "./column-wall";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const animate = vi.fn();
beforeEach(() => {
  animate.mockClear();
  window.matchMedia = (() => ({ matches: false, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
  // jsdom lays nothing out: give the wall a width, and tiles somewhere to rise.
  Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, get: () => 800 });
  (HTMLElement.prototype as unknown as { animate: unknown }).animate = animate;
});
afterEach(() => {
  delete (HTMLElement.prototype as unknown as { animate?: unknown }).animate;
  document.body.innerHTML = "";
});

const items = ["a", "b", "c"].map((key) => ({ key, content: <span>{key}</span> }));
function draw(enter: boolean) {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  act(() => root.render(<ColumnWall label="Parts for sale" items={items} enter={enter} />));
  return root;
}

/** The drawing's first arrival (round 9, 25): the wall rises, once. */
describe("ColumnWall, arriving (round 9, 25)", () => {
  it("on a first arrival the tiles in view rise into place, a step apart, after the head", () => {
    const root = draw(true);
    expect(animate.mock.contexts.map((el) => (el as HTMLElement).dataset.key)).toEqual(["a", "b", "c"]);
    expect(animate.mock.calls.map((call) => (call[1] as { delay: number }).delay)).toEqual([200, 240, 280]);
    act(() => root.unmount());
  });

  it("a Back or a tap draws it still", () => {
    const root = draw(false);
    expect(animate).not.toHaveBeenCalled();
    act(() => root.unmount());
  });

  it("with reduce motion on, it is still", () => {
    window.matchMedia = (() => ({ matches: true, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
    const root = draw(true);
    expect(animate).not.toHaveBeenCalled();
    act(() => root.unmount());
  });
});

/** A suspected cost, confirmed (round 9): a wall of hundreds of parts was
 *  placed afresh on every render and resize notice, rewriting every tile. */
describe("ColumnWall, placing again (round 9)", () => {
  it("a render that changes nothing writes no tile again; a new tile is placed", () => {
    const many = Array.from({ length: 400 }, (_, i) => ({ key: `p${i}`, content: <span>{i}</span> }));
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    act(() => root.render(<ColumnWall label="Parts for sale" items={many} />));
    const writes = vi.spyOn(CSSStyleDeclaration.prototype, "setProperty");
    act(() => root.render(<ColumnWall label="Parts for sale" items={[...many]} />));
    expect(writes).not.toHaveBeenCalled();
    act(() => root.render(<ColumnWall label="Parts for sale" items={[...many, { key: "new", content: <span>new</span> }]} />));
    expect(writes.mock.calls.some(([name]) => name === "--y")).toBe(true);
    writes.mockRestore();
    act(() => root.unmount());
  });
});

/** Back (round 9): a part keeps its column, so it is where it was left. */
describe("ColumnWall, Back", () => {
  it("draws the tiles in the columns they had, not the ones a fresh placing gives", () => {
    const tall: Record<string, number> = { a: 100, b: 10, c: 10, d: 10 };
    const height = vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockImplementation(function (this: HTMLElement) {
      return tall[this.dataset.key ?? ""] ?? 0;
    });
    const real = window.getComputedStyle;
    const style = vi.spyOn(window, "getComputedStyle").mockImplementation((el) => {
      const base = real(el);
      return new Proxy(base, {
        get: (target, name) =>
          name === "getPropertyValue"
            ? (prop: string) => (prop === "--cols" ? "2" : target.getPropertyValue(prop))
            : name === "columnGap" || name === "rowGap"
              ? "0px"
              : Reflect.get(target, name),
      });
    });
    try {
      const four = ["a", "b", "c", "d"].map((key) => ({ key, content: <span>{key}</span> }));
      const host = document.createElement("div");
      document.body.append(host);
      const root = createRoot(host);
      // First drawn with "a" tall (its photo not in yet): b, c and d stack beside it.
      act(() => root.render(<ColumnWall label="Parts for sale" keep="back-test" items={four} />));
      // The photo comes in: "a" is as short as the rest; every tile keeps its column.
      tall.a = 10;
      act(() => root.render(<ColumnWall label="Parts for sale" keep="back-test" items={[...four]} />));
      const column = () => Object.fromEntries([...host.querySelectorAll<HTMLElement>("li")].map((li) => [li.dataset.key, li.style.getPropertyValue("--x")]));
      const left = column();
      expect(left.c).toBe("400px");
      act(() => root.unmount());
      // Back: placed afresh "c" would go under "a"; it stays where it was.
      const again = createRoot(host);
      act(() => again.render(<ColumnWall label="Parts for sale" keep="back-test" restore items={four} />));
      expect(column()).toEqual(left);
      act(() => again.unmount());
    } finally {
      height.mockRestore();
      style.mockRestore();
    }
  });
});

/** Narrowed (the drawing's home.js, 18 Dec 2026): in the frame the new wall
 *  is drawn, what went leaves from where it stood, what stays glides in a
 *  short wave, what is new rises top row first, and the height eases. */
describe("ColumnWall, narrowed as the drawing", () => {
  // Where each tile stands on the screen, by its key; the wall's own box is at the top.
  const spots: Record<string, { x: number; y: number }> = {};
  let boxes: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    window.scrollTo = (() => {}) as typeof window.scrollTo;
    boxes = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      const at = spots[this.dataset.key ?? ""] ?? { x: 0, y: 0 };
      return { left: at.x, top: at.y, right: at.x + 100, bottom: at.y + 100, width: 100, height: 100, x: at.x, y: at.y, toJSON() {} } as DOMRect;
    });
  });
  afterEach(() => boxes.mockRestore());

  const wall = (keys: string[], glide: boolean, fresh = false) => (
    <ColumnWall label="Parts for sale" keep="narrow-test" glide={glide} fresh={fresh} items={keys.map((key) => ({ key, content: <span>{key}</span> }))} />
  );

  function narrow(from: Array<[string, number, number]>, to: Array<[string, number, number]>, fresh = false) {
    const host = document.createElement("div");
    document.body.append(host);
    for (const [key, x, y] of from) spots[key] = { x, y };
    const first = createRoot(host);
    act(() => first.render(wall(from.map(([key]) => key), false)));
    act(() => first.unmount());
    animate.mockClear();
    for (const [key, x, y] of to) spots[key] = { x, y };
    const next = createRoot(host);
    act(() => next.render(wall(to.map(([key]) => key), true, fresh)));
    const calls = animate.mock.calls.map((call, i) => ({
      el: animate.mock.contexts[i] as HTMLElement,
      frames: call[0] as Keyframe[],
      timing: call[1] as KeyframeAnimationOptions,
    }));
    return { calls, done: () => act(() => next.unmount()) };
  }

  it("a part that went leaves from where it stood, shrinking and fading, first", () => {
    const { calls, done } = narrow([["a", 0, 0], ["b", 400, 0]], [["b", 0, 0]]);
    const leaving = calls.filter((call) => call.el.classList.contains("narrow__gone"));
    expect(leaving.map((call) => call.el.dataset.key)).toEqual(["a"]);
    expect(leaving[0].timing).toMatchObject({ duration: 180 });
    expect(leaving[0].frames.at(-1)).toMatchObject({ opacity: 0, scale: 0.94 });
    expect(leaving[0].el.getAttribute("aria-hidden")).toBe("true");
    done();
  });

  it("what stays glides over the drawing's 460ms, in a wave by how far down the screen it stands", () => {
    window.innerHeight = 1000;
    const { calls, done } = narrow(
      [["a", 400, 0], ["b", 400, 500]],
      [["a", 0, 0], ["b", 0, 500]]
    );
    const glides = calls.filter((call) => call.el.dataset.key && !call.el.classList.contains("narrow__gone") && "translate" in (call.frames[0] ?? {}));
    expect(glides.map((call) => [call.el.dataset.key, call.timing.duration, call.timing.delay])).toEqual([
      ["a", 460, 0],
      ["b", 460, 35],
    ]);
    expect(glides[0].frames[0]).toMatchObject({ translate: "400px 0px" });
    done();
  });

  it("new parts in view rise after, top row first then left to right, 30ms apart; below the screen they are simply there", () => {
    window.innerHeight = 1000;
    const { calls, done } = narrow(
      [["a", 0, 0]],
      [["a", 0, 0], ["c", 400, 0], ["b", 0, 300], ["d", 0, 2000]]
    );
    const rising = calls.filter((call) => call.el.dataset.key && "translate" in (call.frames[0] ?? {}) && call.frames[0].translate === "0 24px");
    expect(rising.map((call) => [call.el.dataset.key, call.timing.delay])).toEqual([
      ["c", 90],
      ["b", 120],
    ]);
    done();
  });

  it("cut to the top from far down, nothing glides: every part in view rises", () => {
    window.innerHeight = 1000;
    const { calls, done } = narrow([["a", 400, 0]], [["a", 0, 0]], true);
    expect(calls.filter((call) => call.el.dataset.key === "a").map((call) => call.frames[0])).toEqual([{ translate: "0 24px" }, { opacity: 0 }]);
    done();
  });

  it("the wall's height eases from the old to the new", () => {
    const tall = vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockImplementation(function (this: HTMLElement) {
      return this.dataset.key ? 100 : this.tagName === "UL" ? Number.parseFloat(this.style.height) || 0 : 0;
    });
    try {
      const { calls, done } = narrow([["a", 0, 0], ["b", 0, 100], ["c", 0, 200]], [["a", 0, 0]]);
      const height = calls.find((call) => call.el.tagName === "UL");
      expect(height?.frames).toEqual([{ height: "300px" }, { height: "100px" }]);
      done();
    } finally {
      tall.mockRestore();
    }
  });

  it("every new tile on screen rises, the steps stopping after twelve; what is below the screen is simply there (finding 17)", () => {
    window.innerHeight = 800;
    const from: Array<[string, number, number]> = [["a", 0, 0]];
    const to: Array<[string, number, number]> = [["a", 0, 0], ...Array.from({ length: 15 }, (_, i) => [`n${i}`, (i % 3) * 200, 100 + Math.floor(i / 3) * 120] as [string, number, number]), ["far", 0, 1650]];
    const { calls, done } = narrow(from, to);
    const rising = calls.filter((call) => call.frames[0]?.translate === "0 24px").map((call) => call.el.dataset.key);
    expect(rising).toHaveLength(15);
    expect(rising).not.toContain("far");
    // As the drawing: 90ms, then 30ms a tile, no later than the twelfth's.
    const delays = calls.filter((call) => call.frames[0]?.translate === "0 24px").map((call) => Math.round(Number(call.timing.delay)));
    expect(delays.slice(0, 3)).toEqual([90, 120, 150]);
    expect(delays.slice(11)).toEqual([420, 420, 420, 420]);
    expect(calls.filter((call) => call.el.dataset.key === "far")).toEqual([]);
    done();
  });

  it("an answer that drew no wall lets the last wall's places go: the next wall moves from nothing (finding 20)", () => {
    const host = document.createElement("div");
    document.body.append(host);
    spots.a = { x: 400, y: 0 };
    const first = createRoot(host);
    act(() => first.render(wall(["a", "b"], false)));
    act(() => first.unmount());
    // The answer had no parts: no wall took the places.
    forgetNarrowing("narrow-test");
    animate.mockClear();
    spots.a = { x: 0, y: 0 };
    const next = createRoot(host);
    act(() => next.render(wall(["a", "c"], true)));
    expect(animate).not.toHaveBeenCalled();
    expect(host.querySelector(".narrow__gone")).toBeNull();
    act(() => next.unmount());
  });

  it("asking for less movement mid-move ends it at once: the leaving copies go, the wall says it has stopped (findings 18, 19)", () => {
    const listeners: Array<(event: { matches: boolean }) => void> = [];
    let reduce = false;
    window.matchMedia = (() => ({
      get matches() {
        return reduce;
      },
      addEventListener: (_: string, listen: (event: { matches: boolean }) => void) => listeners.push(listen),
      removeEventListener() {},
    })) as unknown as typeof window.matchMedia;
    const cancelled: number[] = [];
    animate.mockImplementation(() => {
      const run = {
        onfinish: null as null | (() => void),
        oncancel: null as null | (() => void),
        cancel() {
          cancelled.push(1);
          run.oncancel?.();
        },
      };
      return run;
    });
    try {
      const { done } = narrow([["a", 0, 0], ["b", 400, 0]], [["b", 0, 0], ["c", 400, 0]]);
      expect(document.querySelector(".narrow__gone")).not.toBeNull();
      expect(document.querySelector("[data-narrowing]")).not.toBeNull();
      reduce = true;
      act(() => listeners.forEach((listen) => listen({ matches: true })));
      expect(document.querySelector(".narrow__gone"), "the leaving copy is gone").toBeNull();
      expect(document.querySelector("[data-narrowing]")).toBeNull();
      expect(cancelled.length).toBeGreaterThan(0);
      done();
    } finally {
      animate.mockReset();
    }
  });

  it("a leaving copy whose animation is cancelled is taken away, the wall still there (finding 18)", () => {
    animate.mockImplementation(function () {
      const run = { onfinish: null as null | (() => void), oncancel: null as null | (() => void), cancel() {} };
      runs.push(run);
      return run;
    });
    const runs: Array<{ oncancel: null | (() => void) }> = [];
    try {
      const { done } = narrow([["a", 0, 0], ["b", 400, 0]], [["b", 0, 0]]);
      expect(document.querySelector(".narrow__gone")).not.toBeNull();
      act(() => runs.forEach((run) => run.oncancel?.()));
      expect(document.querySelector(".narrow__gone")).toBeNull();
      expect(document.querySelector("[data-key='b']")).not.toBeNull();
      done();
    } finally {
      animate.mockReset();
    }
  });

  it("with reduce motion on, the new wall is a cut", () => {
    window.matchMedia = (() => ({ matches: true, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
    const { calls, done } = narrow([["a", 400, 0], ["b", 0, 0]], [["a", 0, 0], ["c", 400, 0]]);
    expect(calls).toEqual([]);
    done();
  });
});

/** Finding 16: the wall's own height (what a narrowing eases) is never a
 *  reason to place it again; a new width, or a tile's new height, is, once a frame. */
describe("ColumnWall, what places it again", () => {
  it("a wrapper notice at the same width reads no tile; a new width places once a frame", () => {
    const observers: Array<{ callback: () => void; targets: Element[] }> = [];
    vi.stubGlobal(
      "ResizeObserver",
      class {
        entry: { callback: () => void; targets: Element[] };
        constructor(callback: () => void) {
          this.entry = { callback, targets: [] };
          observers.push(this.entry);
        }
        observe(target: Element) {
          this.entry.targets.push(target);
        }
        unobserve() {}
        disconnect() {}
      }
    );
    const frames: FrameRequestCallback[] = [];
    const raf = vi.spyOn(window, "requestAnimationFrame").mockImplementation((run) => {
      frames.push(run);
      return frames.length;
    });
    let width = 800;
    Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, get: () => width });
    const reads = vi.fn(() => 50);
    const tall = vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockImplementation(reads);
    try {
      const host = document.createElement("div");
      document.body.append(host);
      const root = createRoot(host);
      act(() => root.render(<ColumnWall label="Parts for sale" items={items} />));
      const wrapper = observers.find((o) => o.targets.some((t) => t.classList.contains("colwall")))!;
      reads.mockClear();
      for (let i = 0; i < 30; i += 1) wrapper.callback();
      expect(frames).toHaveLength(0);
      expect(reads).not.toHaveBeenCalled();
      width = 640;
      wrapper.callback();
      wrapper.callback();
      expect(frames).toHaveLength(1);
      act(() => frames.splice(0).forEach((run) => run(0)));
      expect(reads).toHaveBeenCalled();
      act(() => root.unmount());
    } finally {
      raf.mockRestore();
      tall.mockRestore();
      vi.unstubAllGlobals();
      Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, get: () => 800 });
    }
  });
});
