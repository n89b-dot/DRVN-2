// @vitest-environment jsdom
import { act, type MouseEvent as ReactMouseEvent } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { Narrowing } from "./narrowing";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const animate = vi.fn();
let root: Root;
let host: HTMLDivElement;
beforeEach(() => {
  animate.mockClear();
  window.history.replaceState(null, "", "/orders");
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

// Next's Link calls preventDefault in React's own listener.
const NextLikeLink = ({ href, children }: { href: string; children: string }) => (
  <a href={href} onClick={(event: ReactMouseEvent) => event.preventDefault()}>
    {children}
  </a>
);

// jsdom lays nothing out, so each row is told where it stands: by its link.
const top: Record<string, number> = {};
const draw = (ids: string[]) => {
  act(() =>
    root.render(
      <>
        <NextLikeLink href="/orders?status=paid">Paid</NextLikeLink>
        <NextLikeLink href="/orders?page=2">Next page</NextLikeLink>
        <NextLikeLink href="/orders/o1">An order</NextLikeLink>
        <Narrowing keep="orders">
          <div className="rowlist">
            {ids.map((id) => (
              <a key={id} href={`/orders/${id}`} className="order">
                {id}
              </a>
            ))}
          </div>
        </Narrowing>
      </>
    )
  );
};
// Read at measuring time, as a browser would: the rows are drawn before the
// test says where they stand.
Object.defineProperty(HTMLAnchorElement.prototype, "getBoundingClientRect", {
  configurable: true,
  value(this: HTMLAnchorElement) {
    const at = top[this.textContent ?? ""] ?? 0;
    return { left: 0, top: at, bottom: at + 80, width: 600, height: 80 } as DOMRect;
  },
});
const wrap = () => host.querySelector(".narrowing")!;
const press = (name: string) =>
  act(() => {
    const link = [...host.querySelectorAll("a")].find((a) => a.textContent === name)!;
    link.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 }));
  });
const moved = () => animate.mock.contexts.map((el) => (el as HTMLElement).textContent);

/** DESIGN.md, Movement, "Narrow", for rows. */
describe("Narrowing", () => {
  it("a filter on the same page dims the rows; then what went leaves, what stayed glides, what is new rises 12px", () => {
    Object.assign(top, { o1: 0, o2: 100, o3: 200 });
    draw(["o1", "o2", "o3"]);
    press("Paid");
    expect(wrap().hasAttribute("data-waiting")).toBe(true);

    Object.assign(top, { o2: 0, o3: 200, o4: 100 });
    draw(["o2", "o3", "o4"]);
    expect(wrap().hasAttribute("data-waiting")).toBe(false);
    expect(moved()).toEqual(["o1", "o2", "o4"]);
    expect(animate.mock.calls[1][0][0]).toEqual({ translate: "0px 100px" });
    expect(animate.mock.calls[2][0][0]).toEqual({ opacity: 0, translate: "0 12px" });
  });

  it("a new page of the same list, or a row opened, asks nothing and moves nothing", () => {
    draw(["o1", "o2"]);
    press("Next page");
    press("An order");
    expect(wrap().hasAttribute("data-waiting")).toBe(false);
    draw(["o3", "o4"]);
    expect(animate).not.toHaveBeenCalled();
  });

  it("drawn again with nothing asked (a Back, a refresh), it is still", () => {
    draw(["o1", "o2"]);
    draw(["o2", "o1"]);
    expect(animate).not.toHaveBeenCalled();
  });

  it("a Back after a filter was asked for, before it came in, draws the list still", () => {
    Object.assign(top, { o1: 0, o2: 100 });
    draw(["o1", "o2"]);
    press("Paid");
    window.dispatchEvent(new PopStateEvent("popstate"));
    Object.assign(top, { o2: 0, o3: 100 });
    draw(["o2", "o3"]);
    expect(animate).not.toHaveBeenCalled();
  });

  it("with reduce motion on, the new rows are a plain cut: nothing leaves, glides or rises", () => {
    const before = window.matchMedia;
    window.matchMedia = ((query: string) => ({ matches: query.includes("reduce") }) as MediaQueryList) as typeof window.matchMedia;
    try {
      Object.assign(top, { o1: 0, o2: 100 });
      draw(["o1", "o2"]);
      press("Paid");
      Object.assign(top, { o2: 0, o3: 100 });
      draw(["o2", "o3"]);
      expect(wrap().hasAttribute("data-waiting")).toBe(false);
      expect(animate).not.toHaveBeenCalled();
      expect(host.querySelector(".narrow__gone")).toBeNull();
    } finally {
      window.matchMedia = before;
    }
  });
});
