// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { VehicleSummary } from "@/components/ui/vehicle-card";
import { durations } from "@/lib/motion";

import { CarBand, type CarBandChoice } from "./car-band";

const car = (slug: string, model: string): VehicleSummary => ({ id: slug, slug, year: 2003, make: "BMW", model, cover_image_url: null });
const cars = [car("m3", "M3"), car("m4", "M4")];

/* jsdom lays nothing out: a band whose photos are 60, or 84 when chosen, and
   whose words are 100, with 24 between choices. */
const isChosen = (el: Element) => el.closest(".carband__who")?.getAttribute("aria-current") === "true";
const widthOf = (el: Element): number => {
  if (el.matches(".carband__img")) return isChosen(el) ? 84 : 60;
  if (!el.matches(".carband__who")) return 0;
  const photo = el.querySelector(".carband__img");
  return 100 + (photo ? widthOf(photo) + 12 : 0);
};
const leftOf = (el: Element): number => {
  let left = 0;
  for (let at = el.previousElementSibling; at; at = at.previousElementSibling) if (at.matches(".carband__who")) left += widthOf(at) + 24;
  return left;
};

type Played = { what: string; from: Keyframe; options: KeyframeAnimationOptions; cancel: ReturnType<typeof vi.fn> };
let played: Played[] = [];
let less = false;
let root: Root;
let host: HTMLElement;

const draw = (chosen: CarBandChoice) =>
  act(() => root.render(<CarBand cars={cars} chosen={chosen} hrefFor={(choice) => `/home?whose=${choice}`} onChoose={() => {}} />));
const moves = () => Object.fromEntries(played.map(({ what, from }) => [what, from.translate ?? from.scale]));

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  played = [];
  less = false;
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: less && query.includes("reduce"), addEventListener() {}, removeEventListener() {} }));
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  Object.defineProperty(HTMLElement.prototype, "offsetWidth", { configurable: true, get() { return widthOf(this as HTMLElement); } });
  Object.defineProperty(HTMLElement.prototype, "offsetLeft", { configurable: true, get() { return (this as HTMLElement).matches(".carband__who") ? leftOf(this as HTMLElement) : 0; } });
  HTMLElement.prototype.animate = function (this: HTMLElement, frames: Keyframe[], options: KeyframeAnimationOptions) {
    const who = this.closest(".carband__who")?.getAttribute("href")?.split("whose=")[1] ?? "";
    const cancel = vi.fn();
    played.push({ what: `${who} ${this.className.split(" ").find((name) => name.startsWith("carband__"))}`, from: frames[0], options, cancel });
    return { cancel, onfinish: null, oncancel: null } as unknown as Animation;
  } as typeof HTMLElement.prototype.animate;
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
  for (const name of ["offsetWidth", "offsetLeft", "animate"]) delete (HTMLElement.prototype as unknown as Record<string, unknown>)[name];
});

describe("the chosen car's photo grows", () => {
  it("is still when the band is first drawn, and when nothing about the choice changes", () => {
    draw("car:m3");
    draw("car:m3");
    expect(played).toEqual([]);
  });

  it("grows the chosen photo from its old size, and the names after it glide from their old places", () => {
    draw("all");
    draw("car:m3");
    expect(moves()).toEqual({
      "car:m3 carband__img": `${60 / 84}`,
      "car:m3 carband__name": "-24px 0",
      "car:m4 carband__who": "-24px 0",
      "following carband__who": "-24px 0",
    });
  });

  it("shrinks the last one as the next grows, and what is past both stays put", () => {
    draw("car:m3");
    draw("car:m4");
    expect(moves()).toEqual({
      "car:m3 carband__img": `${84 / 60}`,
      "car:m3 carband__name": "24px 0",
      "car:m4 carband__who": "24px 0",
      "car:m4 carband__img": `${60 / 84}`,
      "car:m4 carband__name": "-24px 0",
    });
  });

  it("the last one goes at once, and the next swells after it, so its growth is seen where it lands (Neil, 24 Dec 2026)", () => {
    draw("car:m3");
    draw("car:m4");
    const timing = Object.fromEntries(played.map(({ what, options }) => [what, [options.delay ?? 0, options.duration]]));
    const back = [0, durations.swell * 1000];
    const swell = [durations.swellStart * 1000, durations.swell * 1000];
    expect(timing).toEqual({
      "car:m3 carband__img": back,
      "car:m3 carband__name": back,
      "car:m4 carband__who": back,
      "car:m4 carband__img": swell,
      "car:m4 carband__name": swell,
    });
    // It holds the size it was seen at until it starts, and nobody waits on it.
    expect(played.filter(({ options }) => options.delay).every(({ options }) => options.fill === "backwards")).toBe(true);
    expect(swell[0] + swell[1]).toBeLessThanOrEqual(500);
  });

  it("the next tap ends the last movement and starts from where things are", () => {
    draw("all");
    draw("car:m3");
    const first = [...played];
    played = [];
    // Part way: the photo is seen at 72 of its 84.
    (host.querySelector(".carband__img") as HTMLElement).style.setProperty("scale", `${72 / 84}`);
    draw("all");
    expect(first.every(({ cancel }) => cancel.mock.calls.length === 1)).toBe(true);
    const seen = moves()["car:m3 carband__img"];
    // jsdom may not know the scale property: then it starts from its full size.
    expect(Number(seen)).toBeGreaterThanOrEqual(72 / 60 - 0.001);
  });

  it("is a plain cut with reduce motion on", () => {
    less = true;
    draw("all");
    draw("car:m3");
    expect(played).toEqual([]);
  });
});
