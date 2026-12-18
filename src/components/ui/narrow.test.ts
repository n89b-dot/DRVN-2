// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { measure, playNarrow } from "./narrow";

describe("Narrow's moves (DESIGN.md, Movement)", () => {
  const tops = new Map<Element, number>();
  let animate: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    animate = vi.fn();
    Object.defineProperty(HTMLElement.prototype, "animate", { value: animate, configurable: true });
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      const top = tops.get(this) ?? 0;
      return { top, bottom: top + 50, left: 0, right: 100, width: 100, height: 50, x: 0, y: top, toJSON: () => ({}) } as DOMRect;
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    document.body.innerHTML = "";
    tops.clear();
  });

  function rows(keys: string[], at: number[]) {
    document.body.innerHTML = `<ul>${keys.map((k) => `<li data-key="${k}">${k}</li>`).join("")}</ul>`;
    const items = [...document.querySelectorAll("li")] as HTMLElement[];
    items.forEach((item, i) => tops.set(item, at[i]));
    return items;
  }

  it("what stays is held at its old place while it waits its turn in the wave", () => {
    const before = measure(rows(["a", "b", "c"], [0, 50, 100]));
    const items = rows(["b", "c"], [0, 50]);
    playNarrow(items, before, { ghostIn: document.body });
    const glides = animate.mock.calls.filter((call) => "translate" in call[0][0] && !("opacity" in call[0][0]));
    expect(glides).toHaveLength(2);
    for (const [, options] of glides) expect(options.fill).toBe("backwards");
  });

  it("rows that share a name: the first one measured is the one that moves", () => {
    const before = measure(rows(["x", "x"], [0, 50]));
    expect(before.get("x")?.y).toBe(0);
    const items = rows(["x", "x"], [100, 150]);
    playNarrow(items, before, { ghostIn: document.body });
    expect(animate).toHaveBeenCalledTimes(1);
    expect(animate.mock.contexts[0]).toBe(items[0]);
  });
});
