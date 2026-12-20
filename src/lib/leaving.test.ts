// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { LEAVING_FOR_MS, LEAVING_SCRIPT } from "./leaving";

const ours = "/_next/static/chunks/error-page.js";

/** A script as the loader adds it: `failed` is the loader being told. */
function ask(src = ours) {
  const failed = vi.fn();
  const script = document.createElement("script");
  script.src = src;
  script.onerror = failed;
  document.head.append(script);
  return { script, failed };
}
const drop = (script: Element) => script.dispatchEvent(new Event("error"));
const inHead = () => [...document.head.querySelectorAll("script")];

/** An event stamped by the page's clock, as a browser does (jsdom's is the date). */
function send(on: EventTarget, event: Event) {
  Object.defineProperty(event, "timeStamp", { value: performance.now() });
  on.dispatchEvent(event);
}

function tap({ answered = false } = {}) {
  const link = document.createElement("a");
  link.href = "/marketplace";
  // Answered in place: the page's own script took the tap, after this one heard it.
  link.addEventListener("click", (event) => answered && event.preventDefault());
  document.body.append(link);
  send(link, new MouseEvent("click", { bubbles: true, cancelable: true }));
}

describe("a script dropped as the page is left", () => {
  let later = 0;
  const now = performance.now.bind(performance);

  beforeAll(() => {
    (0, eval)(LEAVING_SCRIPT);
  });
  beforeEach(() => {
    // Each test starts long after the last one's taps.
    later += LEAVING_FOR_MS * 2;
    vi.useFakeTimers({ toFake: ["setTimeout"] });
    vi.spyOn(performance, "now").mockImplementation(() => now() + later);
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
    document.head.replaceChildren();
    document.body.replaceChildren();
  });

  it("is a failure when no one is leaving", () => {
    const { script, failed } = ask();
    drop(script);
    expect(failed).toHaveBeenCalledOnce();
  });

  it("is asked for again after a tap on a link, and the loader is not told", () => {
    const { script, failed } = ask();
    tap();
    drop(script);
    expect(failed).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1_000);
    // By its address as written: the loader knows it by that, not by the whole one.
    expect(inHead().map((s) => s.getAttribute("src"))).toEqual([ours]);
    expect(inHead()[0]).not.toBe(script);
  });

  it("is a failure after a tap the page answered itself", () => {
    const { script, failed } = ask();
    tap({ answered: true });
    drop(script);
    expect(failed).toHaveBeenCalledOnce();
  });

  it("is held when a form is sent or the browser says the page is being left", () => {
    for (const type of ["submit", "beforeunload"]) {
      later += LEAVING_FOR_MS * 2;
      const { script, failed } = ask();
      send(type === "submit" ? document.body : window, new Event(type, { bubbles: true }));
      drop(script);
      expect(failed, type).not.toHaveBeenCalled();
    }
  });

  it("is told to the loader once the next page has had its time", () => {
    const { script, failed } = ask();
    tap();
    drop(script);
    vi.advanceTimersByTime(1_000);
    later += LEAVING_FOR_MS;
    drop(inHead()[0]);
    expect(failed).toHaveBeenCalledOnce();
  });

  it("is left alone when it is not one of ours", () => {
    const { script, failed } = ask("https://js.stripe.com/v3/");
    tap();
    drop(script);
    expect(failed).toHaveBeenCalledOnce();
  });
});
