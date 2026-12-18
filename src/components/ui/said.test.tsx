// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { Said } from "./said";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const say = (words: string) => act(() => root.render(<Said words={words}>{words}</Said>));
/** jsdom has no AnimationEvent: React hears the prefixed name there. */
function ended(el: Element, animationName: string) {
  act(() => {
    for (const type of ["animationend", "webkitAnimationEnd"]) {
      const event = new Event(type, { bubbles: true });
      Object.defineProperty(event, "animationName", { value: animationName });
      el.dispatchEvent(event);
    }
  });
}

/** Say (DESIGN.md, Movement): words that change in place, once. */
describe("Said", () => {
  it("draws its first words still", () => {
    say("Paid");
    expect(host.querySelector(".said__now")!.classList.contains("is-arriving")).toBe(false);
    expect(host.querySelector(".said__was")).toBeNull();
  });

  it("a change draws the new words rising and the old leaving, hidden from screen readers", () => {
    say("Paid");
    say("Dispatched");
    const now = host.querySelector(".said__now")!;
    const was = host.querySelector(".said__was")!;
    expect(now.textContent).toBe("Dispatched");
    expect(now.classList.contains("is-arriving")).toBe(true);
    expect(was.textContent).toBe("Paid");
    expect(was.getAttribute("aria-hidden")).toBe("true");
    // The old go first; the new are still rising.
    ended(was, "said-leave");
    expect(host.querySelector(".said__was")).toBeNull();
    expect(now.classList.contains("is-arriving")).toBe(true);
    ended(host.querySelector(".said__now")!, "said-arrive");
    expect(host.querySelector(".said__now")!.classList.contains("is-arriving")).toBe(false);
  });

  it("the same words drawn again change nothing", () => {
    say("Paid");
    say("Paid");
    expect(host.querySelector(".said__was")).toBeNull();
    expect(host.querySelector(".said__now")!.classList.contains("is-arriving")).toBe(false);
  });
});
