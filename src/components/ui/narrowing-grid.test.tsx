// @vitest-environment jsdom
import { act, type FormEvent, type MouseEvent as ReactMouseEvent } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { askNarrow, stillAsked } from "./narrow";
import { NarrowingGrid } from "./narrowing-grid";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const animate = vi.fn();
let root: Root;
let host: HTMLDivElement;
beforeEach(() => {
  animate.mockClear();
  window.history.replaceState(null, "", "/marketplace");
  window.matchMedia = (() => ({ matches: false, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
  (HTMLElement.prototype as unknown as { animate: unknown }).animate = animate;
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  document.body.innerHTML = "";
  delete (HTMLElement.prototype as unknown as { animate?: unknown }).animate;
});

// Next's Link and Form call preventDefault in React's own listener, which
// runs before a listener on the document in the bubble phase. These stand in
// for them, drawn by React in the same root as the list.
const NextLikeLink = ({ href, children }: { href: string; children: string }) => (
  <a href={href} onClick={(event: ReactMouseEvent) => event.preventDefault()}>
    {children}
  </a>
);
const NextLikeForm = ({ refuse = false }: { refuse?: boolean }) => (
  <form
    action="/marketplace"
    onSubmit={(event: FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      const max = event.currentTarget.elements.namedItem("max") as HTMLInputElement;
      if (refuse) max.setCustomValidity("Maximum price must be at least the minimum price.");
    }}
  >
    <input name="q" defaultValue="intake" />
    <input name="max" defaultValue="" />
    <button type="submit">Search</button>
  </form>
);

// jsdom lays nothing out, so each tile is told where it stands: by its key.
const spot: Record<string, number> = {};
const draw = (keys: string[], refuse = false) => {
  act(() =>
    root.render(
      <>
        <NextLikeLink href="/marketplace/engine">Engine</NextLikeLink>
        <NextLikeLink href="/marketplace">All</NextLikeLink>
        <NextLikeLink href={`/listings/${keys[0]}`}>A part</NextLikeLink>
        <NextLikeForm refuse={refuse} />
        <NarrowingGrid
          keep="/marketplace"
          within="/marketplace"
          className="partgrid__list"
          label="Parts for sale"
          items={keys.map((key) => ({ key, content: <span>{key}</span> }))}
        />
      </>
    )
  );
  host.querySelectorAll<HTMLElement>("li").forEach((li) => {
    li.getBoundingClientRect = () => ({ left: spot[li.dataset.key!] ?? 0, top: 0, bottom: 200, width: 200, height: 200 }) as DOMRect;
  });
};
const list = () => host.querySelector("ul")!;
const press = (name: string) =>
  act(() => {
    const link = [...host.querySelectorAll("a")].find((a) => a.textContent === name)!;
    link.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 }));
  });
const send = () =>
  act(() => {
    host.querySelector("form")!.dispatchEvent(new SubmitEvent("submit", { bubbles: true, cancelable: true }));
  });

/** DESIGN.md, Movement: a narrowed list (round 9, 26). */
describe("NarrowingGrid (round 9, 26)", () => {
  it("a Next link to a filter dims the list; the new list glides the parts that stay and raises the new", () => {
    Object.assign(spot, { a: 0, b: 300, c: 600 });
    draw(["a", "b", "c"]);
    press("Engine");
    expect(list().hasAttribute("data-waiting")).toBe(true);

    Object.assign(spot, { b: 0, c: 600, d: 300 });
    draw(["b", "c", "d"]);
    expect(list().hasAttribute("data-waiting")).toBe(false);
    // a went: a copy of it leaves where it stood, first and fast. b glides
    // from 300 to 0; c has not moved; d is new and rises after them.
    expect(animate.mock.contexts.map((el) => (el as HTMLElement).dataset.key)).toEqual(["a", "b", "d"]);
    const gone = animate.mock.contexts[0] as HTMLElement;
    expect(gone.classList.contains("narrow__gone")).toBe(true);
    expect(gone.getAttribute("aria-hidden")).toBe("true");
    expect(animate.mock.calls[0][0]).toEqual([{ opacity: 1, scale: 1 }, { opacity: 0, scale: 0.94 }]);
    expect(animate.mock.calls[0][1]).toMatchObject({ duration: 180 });
    expect(animate.mock.calls[1][0][0]).toEqual({ translate: "300px 0px" });
    expect(animate.mock.calls[2][1]).toMatchObject({ delay: 90 });
  });

  it("an answer with no list lets go of what it was asked from, on its own, in time (night review, finding 22)", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    try {
      draw(["a", "b", "c"]);
      press("Engine");
      expect(stillAsked("/marketplace")).toBe(true);
      // No parts: the page draws no list to take it.
      act(() => root.render(<p>No parts</p>));
      act(() => vi.advanceTimersByTime(10_000));
      expect(stillAsked("/marketplace")).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it("the dim goes when the new list is the same parts in the same order", () => {
    draw(["a", "b"]);
    press("Engine");
    expect(list().hasAttribute("data-waiting")).toBe(true);
    draw(["a", "b"]);
    expect(list().hasAttribute("data-waiting")).toBe(false);
  });

  it("a search sent from a Next form dims it, and the new list clears it", () => {
    draw(["a"]);
    send();
    expect(list().hasAttribute("data-waiting")).toBe(true);
    draw(["b"]);
    expect(list().hasAttribute("data-waiting")).toBe(false);
  });

  it("a form that refuses to send (a field marked invalid) does not dim it", () => {
    draw(["a"], true);
    send();
    expect(list().hasAttribute("data-waiting")).toBe(false);
  });

  it("a filter that navigates in code asks for itself (askNarrow): it dims, unless it goes elsewhere or nowhere new", () => {
    draw(["a", "b"]);
    act(() => { askNarrow("/listings/a"); askNarrow(window.location.pathname + window.location.search); });
    expect(list().hasAttribute("data-waiting")).toBe(false);
    act(() => askNarrow("/marketplace/engine?condition=used"));
    expect(list().hasAttribute("data-waiting")).toBe(true);
    draw(["b"]);
    expect(list().hasAttribute("data-waiting")).toBe(false);
  });

  it("a link to where the page already is neither dims nor waits", () => {
    draw(["a"]);
    press("All");
    expect(list().hasAttribute("data-waiting")).toBe(false);
  });

  it("opening a part, or any page elsewhere, neither dims nor glides", () => {
    draw(["a", "b"]);
    press("A part");
    expect(list().hasAttribute("data-waiting")).toBe(false);
    draw(["b", "c"]);
    expect(animate).not.toHaveBeenCalled();
  });
});
