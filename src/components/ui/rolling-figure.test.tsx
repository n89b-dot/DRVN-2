// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { RollingFigure, rolledFrom } from "./rolling-figure";

describe("RollingFigure", () => {
  it("is the figure as text, one column a digit, the marks standing still", () => {
    const html = renderToStaticMarkup(<RollingFigure value={99} text="99+" from={4} />);
    expect(html.replace(/<[^>]+>/g, "")).toBe("99+");
    expect(html).toContain("is-rolling");
    expect([...html.matchAll(/--from:(\d)/g)].map((m) => m[1])).toEqual(["0", "4"]);
  });

  it("is drawn still without a figure it was, or when the figure is the same", () => {
    expect(renderToStaticMarkup(<RollingFigure value={9} />)).not.toContain("is-rolling");
    expect(renderToStaticMarkup(<RollingFigure value={9} from={9} />)).not.toContain("is-rolling");
  });

  it("once its first digit (the last to turn) has rolled, it is plain text again", () => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    const host = document.createElement("div");
    const root = createRoot(host);
    act(() => root.render(<RollingFigure value={12} from={4} />));
    const end = (el: Element) =>
      act(() => {
        for (const type of ["animationend", "webkitAnimationEnd"]) {
          const event = new Event(type, { bubbles: true });
          Object.defineProperty(event, "animationName", { value: "rollfig-roll" });
          el.dispatchEvent(event);
        }
      });
    const [first, units] = host.querySelectorAll(".rollfig__d");
    end(units);
    expect(host.querySelector(".rollfig")!.classList.contains("is-rolling")).toBe(true);
    end(first);
    expect(host.querySelector(".rollfig")!.classList.contains("is-rolling")).toBe(false);
    expect(host.textContent).toBe("12");
    act(() => root.unmount());
  });

  it("rolls from the old figure's last digits, right-aligned, padded with zeros", () => {
    expect(rolledFrom(4, 2)).toBe("04");
    expect(rolledFrom(12, 1)).toBe("2");
    expect(rolledFrom(null, 2)).toBeNull();
    expect(rolledFrom(1234, 4)).toBe("1234");
  });

  it("never stays rolling: a figure with no digit 0 to 9 is still, and a roll whose end never comes stops", () => {
    expect(renderToStaticMarkup(<RollingFigure value={12} text="١٢" from={0} />)).not.toContain("is-rolling");
    expect(rolledFrom(0, 0)).toBeNull();
    vi.useFakeTimers();
    try {
      (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
      const host = document.createElement("div");
      const root = createRoot(host);
      act(() => root.render(<RollingFigure value={12} from={4} />));
      expect(host.querySelector(".rollfig")!.classList.contains("is-rolling")).toBe(true);
      // No end ever comes: within the roll's own time and a little more, it is text.
      act(() => vi.advanceTimersByTime(1100));
      expect(host.querySelector(".rollfig")!.classList.contains("is-rolling")).toBe(false);
      act(() => root.unmount());
    } finally {
      vi.useRealTimers();
    }
  });
});
