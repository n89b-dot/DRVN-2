// @vitest-environment jsdom
import { act, StrictMode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { CarHead } from "@/components/commerce";
import { Media, ProfileHeader } from "@/components/ui";
import { resetArrive } from "@/lib/motion/arrive";

/** Develop (DESIGN.md, Movement): the large photo at a page's head. */
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
let complete = false;
let less = false;
const golf = "https://img.test/golf.jpg";
beforeEach(() => {
  complete = false;
  less = false;
  resetArrive();
  vi.spyOn(HTMLImageElement.prototype, "complete", "get").mockImplementation(() => complete);
  window.matchMedia = ((query: string) => ({ matches: less, media: query, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.restoreAllMocks();
});
const img = () => host.querySelector("img")!;
const draw = (src: string) => act(() => root.render(<StrictMode><Media src={src} alt="" develops /></StrictMode>));

describe("Develop: a photo comes up as it lands", () => {
  it("one still on its way is held clear, then develops when it lands", () => {
    draw(golf);
    expect(img().className).toContain("develops");
    expect(img().dataset.develop).toBe("held");
    act(() => void img().dispatchEvent(new Event("load")));
    expect(img().dataset.develop).toBeUndefined();
  });

  it("one that fails is let go too, so nothing stays hidden", () => {
    draw(golf);
    act(() => void img().dispatchEvent(new Event("error")));
    expect(host.querySelector('[data-develop="held"]')).toBeNull();
  });

  it("one already here is never held", () => {
    complete = true;
    draw(golf);
    expect(img().dataset.develop).toBeUndefined();
  });

  it("is still after a Back or Forward", () => {
    draw(golf);
    act(() => root.render(null));
    window.dispatchEvent(new PopStateEvent("popstate"));
    draw(golf);
    expect(img().dataset.develop).toBe("still");
  });

  it("is never held with reduce motion on: the stylesheet makes it a cut", () => {
    less = true;
    draw(golf);
    expect(img().dataset.develop).toBeUndefined();
  });

  it("a renewed link to the same photo keeps the photo; another photo is drawn afresh", () => {
    draw(`${golf}?token=one`);
    const first = img();
    draw(`${golf}?token=two`);
    expect(img()).toBe(first);
    draw("https://img.test/giulia.jpg?token=two");
    expect(img()).not.toBe(first);
  });
});

describe("only the large photo at a page's head develops", () => {
  const car = { year: 2019, make: "Volkswagen", model: "Golf R", cover_image_url: golf };
  it.each([
    ["a car's page and the Garage", <CarHead key="a" car={car} />, true],
    ["a member's profile", <ProfileHeader key="b" name="Kaito" avatarUrl="https://img.test/face.jpg" hasCar carPhotoUrl={golf} />, true],
    ["Manage, whose car is a small photo beside its name", <CarHead key="c" car={car} compact />, false],
    ["any other photo", <Media key="d" src={golf} alt="" />, false],
  ])("%s", (_, node, develops) => {
    expect(renderToStaticMarkup(node).match(/develops/g)?.length ?? 0).toBe(develops ? 1 : 0);
  });

  it("a car with no photo has nothing to develop", () => {
    expect(renderToStaticMarkup(<CarHead car={{ ...car, cover_image_url: null }} />)).not.toContain("develops");
  });
});
