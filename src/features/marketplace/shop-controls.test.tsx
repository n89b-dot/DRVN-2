// @vitest-environment jsdom
import fs from "node:fs";
import path from "node:path";
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, replace: push, refresh: vi.fn() }) }));

const askNarrow = vi.fn();
vi.mock("@/components/ui/narrow", async (real) => ({ ...(await real<object>()), askNarrow: (href: string) => askNarrow(href) }));

import { normalizeMarketplaceState, type ListingFilters } from "@/lib/marketplace/state";

import { ShopControls } from "./shop-controls";

let host: HTMLDivElement;
let root: Root;
let phone = true;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) { this.setAttribute("open", ""); };
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) { this.removeAttribute("open"); };
  HTMLElement.prototype.showPopover = vi.fn();
  HTMLElement.prototype.hidePopover = vi.fn();
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: phone && query.includes("max-width"), media: query, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ makes: [], models: [], cars: [], year: null })));
  push.mockReset();
  askNarrow.mockClear();
  phone = true;
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

const alfa = { vehicle: "7-9", make: "Alfa Romeo", model: "Giulia Quadrifoglio" };
const draw = async (filters: ListingFilters) => act(async () => root.render(
  <ShopControls filters={filters} garage={[]} picked={alfa} signedIn={false} offered={{ brands: ["Brembo"], places: ["Austin, TX"], conditions: ["new", "used"] }} empty={Promise.resolve([])} />,
));
const onPhone = () => host.querySelector<HTMLElement>(".shop__phone")!;
const words = (el: Element | null | undefined) => el?.textContent?.replace(/\s+/g, " ").trim();
const press = async (el: Element | null | undefined) => act(async () => { el!.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true })); });
const button = (within: Element, name: string) => [...within.querySelectorAll("button")].find((el) => words(el) === name);
const row = () => [...onPhone().querySelector(".filters--tools")!.querySelectorAll("button, select")].map((el) => (el instanceof HTMLSelectElement ? el.getAttribute("aria-label") : words(el)));

describe("the phone's controls (M-3)", () => {
  it("tell the parts to wait before they go, for a choice made in code", async () => {
    await draw({ category: "performance" });
    const sort = onPhone().querySelector<HTMLSelectElement>("select")!;
    await act(async () => { sort.value = "price_asc"; sort.dispatchEvent(new Event("change", { bubbles: true })); });
    expect(askNarrow).toHaveBeenCalledExactlyOnceWith("/marketplace/performance?sort=price_asc");
    expect(askNarrow.mock.invocationCallOrder[0]).toBeLessThan(push.mock.invocationCallOrder[0]);
  });

  it("are the car's own pill, then one row that never changes: Filters, Part type, the sort", async () => {
    await draw({ category: "performance" });
    expect(words(onPhone().querySelector(".shop__car"))).toBe("Select your car");
    expect(row()).toEqual(["Filters", "Part type", "Sort results"]);
    await draw({ category: "performance", subcategory: "exhaust", condition: "used", min: "100", max: "500", ...{ vehicle: "7-9", vyear: "2024" } });
    expect(row()).toEqual(["Filters", "Part type", "Sort results"]);
    // What was chosen is chips under the row, then Clear.
    expect([...onPhone().querySelector(".shop__chips")!.children].map(words)).toEqual(["Exhaust & Downpipes", "Used", "$100–$500", "Clear"]);
  });

  it("names a long car whole, its make smaller than its model, with a way to let it go", async () => {
    await draw({ category: "performance", vehicle: "7-9", vyear: "2024" });
    const pill = onPhone().querySelector(".shop__car")!;
    expect(words(pill)).toBe("2024 Alfa Romeo Giulia Quadrifoglio");
    expect(words(pill.querySelector(".shop__ym"))).toBe("2024 Alfa Romeo");
    expect(pill.querySelector("button")?.getAttribute("aria-label")).toBe("Car: 2024 Alfa Romeo Giulia Quadrifoglio. Change");
    expect(pill.querySelector('a[aria-label="Clear the car"]')?.getAttribute("href")).toBe("/marketplace/performance");
  });

  it("puts every filter in the one Filters sheet, and Reset takes them all off", async () => {
    await draw({ category: "performance", condition: "used", max: "100", vehicle: "7-9" });
    expect([...onPhone().querySelectorAll("button")].filter((el) => words(el) === "Filters")).toHaveLength(1);
    await press(button(onPhone(), "Filters"));
    const sheet = document.querySelector('[role="dialog"]')!;
    expect([...sheet.querySelectorAll("section")].map((el) => el.getAttribute("aria-label"))).toEqual(["Condition", "Price", "Brand", "Ships from"]);
    await press(button(sheet, "Reset"));
    expect(push).toHaveBeenLastCalledWith("/marketplace/performance?vehicle=7-9", { scroll: false });
  });

  it("gives the title as much room under it as over it, the car 8px and the parts 24px", () => {
    const css = fs.readFileSync(path.join(process.cwd(), "src/app/styles/06-cards-feeds.css"), "utf8");
    const gap = /\.statement\.shop__title \{\s*margin: 40px 0;/;
    expect(css.slice(css.indexOf(".shop__title"))).toMatch(gap);
  });
});

describe("the wide screen's row (M-3)", () => {
  it("is the car, Part type, Condition, Brand, Price, Ships from; Category with none open", async () => {
    phone = false;
    const pills = () => [...host.querySelectorAll(".shop__pills button")].map(words);
    await draw({ category: "performance" });
    expect(pills()).toEqual(["Select your car", "Part type", "Condition", "Brand", "Price", "Ships from"]);
    await draw({ sort: "newest" });
    expect(pills()[1]).toBe("Category");
  });

  it("draws one set of choices, never a second in a closed sheet", async () => {
    phone = false;
    await draw({ category: "performance" });
    await press(button(host.querySelector(".shop__pills")!, "Select your car"));
    expect(document.querySelectorAll('[role="combobox"]')).toHaveLength(1);
    expect(document.querySelectorAll('[role="dialog"]')).toHaveLength(1);
  });
});

/** The page as the browser has it: a choice navigates and the page comes back
 *  for the new address. Another path is another page, drawn anew. */
function Page({ at }: { at: string }) {
  const [address, setAddress] = useState(at);
  push.mockImplementation((href: string) => setAddress(href));
  const url = new URL(address, "http://drvn.test");
  const [, , category, subcategory] = url.pathname.split("/");
  const filters = normalizeMarketplaceState({ ...Object.fromEntries(url.searchParams), category, subcategory });
  return <ShopControls key={url.pathname} filters={filters} garage={[{ id: "g", vehicle: "5-6", vyear: "2024", make: "Volkswagen", model: "Golf R", photo: null, focal: null }]} picked={null} signedIn offered={{ brands: ["Brembo"], places: ["Austin, TX"], conditions: ["new", "used"] }} empty={Promise.resolve([])} />;
}
/** Enter on a control, as a browser does it: the key, then the click. */
const enter = async (el: HTMLElement | null | undefined) => act(async () => {
  el!.focus();
  expect(document.activeElement).toBe(el);
  el!.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
  el!.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
});

describe("the keyboard's place through a choice", () => {
  const name = (el: Element | null) => el?.getAttribute("aria-label") ?? words(el);
  const pills = () => host.querySelector<HTMLElement>(".shop__pills")!;
  const x = (within: Element, label: string) => within.querySelector<HTMLElement>(`a[aria-label="${label}"]`);

  it.each([
    ["Brand", "Brembo", "Brand: Brembo. Change", "Clear brand"],
    ["Ships from", "Austin, TX", "Ships from: Austin, TX. Change", "Clear ships from"],
    // Another page: its row of pills is a new one.
    ["Part type", "Turbos & Superchargers", "Part type: Turbos & Superchargers. Change", "Clear part type"],
    ["Select your car", "2024 Volkswagen Golf R", "Car: 2024 Volkswagen Golf R. Change", "Clear the car"],
  ])("wide: %s, chosen and then cleared, keeps the focus on its pill", async (pill, choice, chosen, clear) => {
    phone = false;
    await act(async () => root.render(<Page at="/marketplace/performance" />));
    await enter(button(pills(), pill));
    await enter(button(host.querySelector('[role="dialog"]')!, choice));
    expect(pills().contains(document.activeElement)).toBe(true);
    expect(name(document.activeElement)).toBe(chosen);
    await enter(x(pills(), clear));
    expect(pills().contains(document.activeElement)).toBe(true);
    expect(name(document.activeElement)).toBe(pill);
  });

  it("wide: choosing a category, whose pill is then Part type, leaves the focus there", async () => {
    phone = false;
    await act(async () => root.render(<Page at="/marketplace?sort=newest" />));
    await enter(button(pills(), "Category"));
    await enter(button(host.querySelector('[role="dialog"]')!, "Engine"));
    expect(document.activeElement).toBe(button(pills(), "Part type"));
  });

  it("wide: a condition is chosen with its panel open, and × gives the focus to the pill", async () => {
    phone = false;
    await act(async () => root.render(<Page at="/marketplace/performance?condition=used" />));
    await enter(x(pills(), "Clear condition"));
    expect(name(document.activeElement)).toBe("Condition");
  });

  it("phone: the car's sheet gives the focus back to the car's pill as it is now drawn", async () => {
    await act(async () => root.render(<Page at="/marketplace/performance" />));
    await enter(button(onPhone(), "Select your car"));
    await enter(button(document.querySelector('[role="dialog"]')!, "2024 Volkswagen Golf R"));
    expect(onPhone().contains(document.activeElement)).toBe(true);
    expect(name(document.activeElement)).toBe("Car: 2024 Volkswagen Golf R. Change");
  });

  it("phone: a chip let go gives the focus to the pill that opens its filters", async () => {
    await act(async () => root.render(<Page at="/marketplace/performance?condition=used" />));
    await enter(x(onPhone(), "Remove filter: Used"));
    expect(document.activeElement).toBe(button(onPhone(), "Filters"));
  });

  it("does not take the focus back once something else has been pressed", async () => {
    phone = false;
    await act(async () => root.render(<Page at="/marketplace/performance" />));
    await enter(button(pills(), "Brand"));
    await enter(button(host.querySelector('[role="dialog"]')!, "Brembo"));
    await act(async () => {
      document.body.dispatchEvent(new Event("pointerdown", { bubbles: true }));
      (document.activeElement as HTMLElement).blur();
    });
    await act(async () => root.render(<Page at="/marketplace/performance" />));
    expect(document.activeElement).toBe(document.body);
  });
});

describe("a typed price (M-3)", () => {
  it("says when it is more than any part can cost, and asks for nothing", async () => {
    phone = false;
    await draw({ category: "performance" });
    await press(button(host.querySelector(".shop__pills")!, "Price"));
    const max = host.querySelector<HTMLInputElement>('input[name="max"]')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(max, "99999999");
      max.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => { max.form!.dispatchEvent(new SubmitEvent("submit", { bubbles: true, cancelable: true })); });
    expect(words(host.querySelector(".popover"))).toContain("A price can't be that high.");
    expect(push).not.toHaveBeenCalled();
  });
});
