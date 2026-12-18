// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { arrive, arrivePage, arrivesOn, pageSteps, resetArrive, sectionOf } from "./arrive";

describe("when a page arrives (Arrive, DESIGN.md Movement)", () => {
  it("names a path's section by its first part", () => {
    expect(sectionOf("/orders/12")).toBe("orders");
    expect(sectionOf("/")).toBe("");
    expect(sectionOf(null)).toBeNull();
  });

  it("arrives only on a move inside the app to another section", () => {
    const move = { history: false, fromCard: false };
    expect(arrivesOn({ path: "/offers", from: "/orders", ...move })).toBe(true);
    expect(arrivesOn({ path: "/orders/12", from: "/orders", ...move })).toBe(false);
    // The document's first load and a refresh.
    expect(arrivesOn({ path: "/orders", from: null, ...move })).toBe(false);
    // Back and Forward.
    expect(arrivesOn({ path: "/offers", from: "/orders", history: true, fromCard: false })).toBe(false);
  });

  it("never arrives on the staff console, auth or the legal pages", () => {
    const move = { from: "/orders", history: false, fromCard: false };
    for (const path of ["/admin", "/admin/orders", "/login", "/signup", "/onboarding/car", "/terms", "/privacy", "/fees", "/docs"]) {
      expect(arrivesOn({ path, ...move }), path).toBe(false);
    }
  });

  it("never arrives on a part reached from its card, whose photo moves", () => {
    expect(arrivesOn({ path: "/listings/7", from: "/marketplace", history: false, fromCard: true })).toBe(false);
    expect(arrivesOn({ path: "/listings/7", from: "/marketplace", history: false, fromCard: false })).toBe(true);
  });
});

describe("what rises on the first screen", () => {
  let animate: ReturnType<typeof vi.fn>;
  const tops = new Map<Element, number>();

  beforeEach(() => {
    resetArrive();
    animate = vi.fn();
    Object.defineProperty(HTMLElement.prototype, "animate", { value: animate, configurable: true });
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      const top = tops.get(this) ?? 0;
      return { top, bottom: top + 100, left: 0, right: 100, width: 100, height: 100, x: 0, y: top, toJSON: () => ({}) } as DOMRect;
    });
    Object.defineProperty(window, "innerHeight", { value: 800, configurable: true });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    document.body.innerHTML = "";
    tops.clear();
  });

  function page(path: string, blocks: number[]) {
    window.history.replaceState(null, "", path);
    document.body.innerHTML = `<main id="main"><div class="wrap">${blocks.map(() => "<section></section>").join("")}</div></main>`;
    const sections = [...document.querySelectorAll("section")];
    sections.forEach((s, i) => tops.set(s, blocks[i]));
    return sections;
  }

  it("finds the page's own pieces under the wrappers", () => {
    const sections = page("/orders", [0, 200]);
    expect(pageSteps(document.getElementById("main")!)).toEqual(sections);
  });

  it("rises the first screen top first, 40ms apart, at most six steps, and nothing below it", async () => {
    page("/orders", [0]);
    arrivePage(); // the first load: still
    await Promise.resolve();
    expect(animate).not.toHaveBeenCalled();

    page("/offers", [0, 100, 200, 300, 400, 500, 600, 700, 900]);
    arrivePage();
    await Promise.resolve();
    expect(animate).toHaveBeenCalledTimes(8);
    const delays = animate.mock.calls.map((call) => (call[1] as KeyframeAnimationOptions).delay);
    expect(delays).toEqual([0, 40, 80, 120, 160, 200, 200, 200]);
  });

  it("stays still on Home, which arrives in its own way", async () => {
    page("/orders", [0]);
    arrivePage();
    page("/home", [0, 100]);
    arrivePage();
    await Promise.resolve();
    expect(animate).not.toHaveBeenCalled();
  });

  it("a move out of Home is known: Orders → Home → Orders arrives, and so does a session begun on Home", async () => {
    page("/orders", [0]);
    arrivePage();
    page("/home", [0]);
    arrivePage();
    page("/orders", [0, 100]);
    arrivePage();
    await Promise.resolve();
    expect(animate).toHaveBeenCalledTimes(2);

    resetArrive();
    animate.mockClear();
    page("/home", [0]); // the first load
    arrivePage();
    page("/offers", [0, 100]);
    arrivePage();
    await Promise.resolve();
    expect(animate).toHaveBeenCalledTimes(2);
  });

  it("a step that holds the buy bar only fades: a translate would pin the bar to the step", async () => {
    page("/orders", [0]);
    arrivePage();
    const [first] = page("/listings/1", [0, 100]);
    first.innerHTML = '<div class="buybar"></div>';
    arrivePage();
    await Promise.resolve();
    expect(animate.mock.calls[0][0]).toEqual([{ opacity: 0 }, { opacity: 1 }]);
    expect(animate.mock.calls[1][0][0]).toHaveProperty("translate");
  });

  it("behind a loading skeleton, the page arrives when it takes the skeleton's place, not the skeleton", async () => {
    page("/orders", [0]);
    arrivePage();
    window.history.replaceState(null, "", "/offers");
    document.body.innerHTML = '<main id="main"><div class="wrap"><div class="is-loading"><i></i><i></i></div></div></main>';
    arrivePage();
    await Promise.resolve();
    expect(animate).not.toHaveBeenCalled();
    const wrap = document.querySelector(".wrap")!;
    wrap.innerHTML = "<section></section><section></section>";
    await new Promise((done) => setTimeout(done, 0));
    expect(animate).toHaveBeenCalledTimes(2);
  });

  it("a block inside another that rises goes with it", async () => {
    page("/orders", [0]);
    arrivePage();
    const [outer] = page("/offers", [0]);
    const inner = document.createElement("div");
    outer.append(inner);
    arrive(outer);
    arrive(inner);
    await Promise.resolve();
    expect(animate).toHaveBeenCalledTimes(1);
  });

  it("with reduce motion on, a page from another section is a plain cut", async () => {
    window.matchMedia = ((query: string) => ({ matches: query.includes("reduce") }) as MediaQueryList) as typeof window.matchMedia;
    try {
      page("/orders", [0]);
      arrivePage();
      page("/offers", [0, 100]);
      arrivePage();
      await Promise.resolve();
      expect(animate).not.toHaveBeenCalled();
    } finally {
      delete (window as { matchMedia?: unknown }).matchMedia;
    }
  });
});
