// @vitest-environment jsdom
import fs from "node:fs";
import path from "node:path";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, replace: push, refresh: vi.fn() }) }));

const askNarrow = vi.fn();
vi.mock("@/components/ui/narrow", async (real) => ({ ...(await real<object>()), askNarrow: (href: string) => askNarrow(href) }));

import type { ListingFilters } from "@/lib/marketplace/state";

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
  push.mockClear();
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
