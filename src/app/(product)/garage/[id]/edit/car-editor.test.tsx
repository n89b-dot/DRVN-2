// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Car, ModItem } from "@/lib/database.types";

/**
 * Manage's one Save changes (7.2c, ruling 6): the details and what's on the
 * car together, never half-saved in silence.
 */

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock("next/navigation", () => ({ unstable_rethrow: () => {}, useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
const updateCar = vi.fn();
const setMainCar = vi.fn();
const saveModItems = vi.fn();
vi.mock("../../actions", () => ({
  updateCar: (...args: unknown[]) => updateCar(...args),
  setMainCar: (...args: unknown[]) => setMainCar(...args),
  saveModItems: (...args: unknown[]) => saveModItems(...args),
  confirmLostModSave: vi.fn(),
  readPartLink: vi.fn(),
  unlinkModListing: vi.fn(),
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const { CarEditor } = await import("./car-editor");

const CAR = {
  id: "car-1",
  owner_id: "user-1",
  slug: "2003-bmw-m3",
  make: "BMW",
  model: "M3",
  year: 2003,
  vin: null,
  vin_decoded_at: null,
  trim: null,
  engine: null,
  drivetrain: null,
  color: "Phoenix Yellow",
  tags: ["Track car"],
  about: null,
  is_public: true,
} as unknown as Car;

let root: Root | null = null;
let host: HTMLDivElement;

beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  for (const fn of [updateCar, setMainCar, saveModItems]) fn.mockReset();
});
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  host.remove();
});

async function draw(held = false, brands?: string[]) {
  await act(async () => {
    root = createRoot(host);
    root.render(
      <CarEditor details={{ car: CAR, isMain: false, held }} mods={{ carId: "car-1", carMake: "BMW", initialMods: [], initialRevision: "rev-1", timeZone: "UTC", brands }} />,
    );
  });
}

function type(selector: string, value: string) {
  const input = host.querySelector<HTMLInputElement>(selector)!;
  act(() => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    setter.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
  });
}

const buttons = (name: string) => [...host.querySelectorAll<HTMLButtonElement>("button")].filter((b) => b.textContent === name);
const bar = () => host.querySelector<HTMLElement>("[data-testid=action-footer]")!;

async function save() {
  await act(async () => {
    buttons("Save changes")[0]!.click();
  });
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

async function addLine(product: string) {
  await act(async () => {
    [...host.querySelectorAll<HTMLElement>("a, button")].find((el) => el.textContent === "+ Add a line")!.click();
  });
  const products = host.querySelectorAll<HTMLInputElement>('input[placeholder="Product"]');
  type(`[id="${products[products.length - 1].id}"]`, product);
}

describe("Manage's one Save changes (7.2c)", () => {
  it("has one Save changes, in the floating bar", async () => {
    await draw();
    expect(buttons("Save changes")).toHaveLength(1);
    expect(buttons("Save the build")).toHaveLength(0);
    expect(bar().textContent).toContain("Saves the details and what's on it together.");
  });

  it("saves the details and the lines together", async () => {
    await draw();
    type("#car-color", "Laguna Seca Blue");
    await addLine("Öhlins Road & Track coilovers");
    expect(bar().textContent).toContain("Unsaved changes");
    updateCar.mockResolvedValueOnce({ ok: "Changes saved." });
    saveModItems.mockResolvedValueOnce({ ok: "Build saved.", revision: "rev-2" });
    await save();
    expect((updateCar.mock.calls[0][1] as FormData).get("color")).toBe("Laguna Seca Blue");
    expect(saveModItems.mock.calls[0][1]).toEqual([expect.objectContaining({ product: "Öhlins Road & Track coilovers" })]);
    expect(bar().textContent).toContain("Saved.");
    expect(bar().textContent).toContain("Everything is saved");
  });

  it("details saved and lines refused: says exactly that, and keeps the typed lines", async () => {
    await draw();
    type("#car-color", "Laguna Seca Blue");
    await addLine("Akrapovič Evolution line");
    updateCar.mockResolvedValueOnce({ ok: "Changes saved." });
    saveModItems.mockResolvedValueOnce({ error: "This list changed in another tab. Reload to see it, then make your change again." });
    await save();
    expect(bar().textContent).toContain("The details saved. What's on it didn't save: This list changed in another tab.");
    expect(bar().textContent).toContain("What you typed is still here.");
    const products = [...host.querySelectorAll<HTMLInputElement>('input[placeholder="Product"]')].map((i) => i.value);
    expect(products).toContain("Akrapovič Evolution line");
    expect(bar().textContent).toContain("Unsaved changes");
  });

  it("only what changed is saved", async () => {
    await draw();
    type("#car-color", "Laguna Seca Blue");
    updateCar.mockResolvedValueOnce({ ok: "Changes saved." });
    await save();
    expect(updateCar).toHaveBeenCalledTimes(1);
    expect(saveModItems).not.toHaveBeenCalled();
  });

  it("My main car is saved by the same button", async () => {
    await draw();
    const main = [...host.querySelectorAll<HTMLInputElement>('input[role="switch"]')].find((input) => input.closest(".switchrow")?.textContent?.includes("My main car"))!;
    await act(async () => {
      main.click();
    });
    expect(setMainCar).not.toHaveBeenCalled();
    updateCar.mockResolvedValueOnce({ ok: "Changes saved." });
    setMainCar.mockResolvedValueOnce({ ok: "Main car set." });
    await save();
    expect((setMainCar.mock.calls[0][1] as FormData).get("car_id")).toBe("car-1");
  });

  it("the details saved but the main car didn't change: says so, never that nothing saved", async () => {
    await draw();
    const main = [...host.querySelectorAll<HTMLInputElement>('input[role="switch"]')].find((input) => input.closest(".switchrow")?.textContent?.includes("My main car"))!;
    await act(async () => {
      main.click();
    });
    updateCar.mockResolvedValueOnce({ ok: "Changes saved." });
    setMainCar.mockResolvedValueOnce({ error: "That car isn't yours." });
    await save();
    expect(bar().textContent).toContain("The details saved, but your main car didn't change: That car isn't yours.");
    expect(bar().textContent).not.toMatch(/Nothing saved|details didn't/);
  });

  it("a lost answer about the details says they may have saved", async () => {
    await draw();
    type("#car-color", "Laguna Seca Blue");
    updateCar.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await save();
    expect(bar().textContent).toContain("We couldn't confirm the details saved. Save again; it won't be saved twice.");
  });

  it("Off since is the reader's day, in the zone the page passes, not the machine's (7.2c)", async () => {
    const off = {
      id: "mod-1",
      car_id: "car-1",
      group_label: "Suspension",
      brand: "Öhlins",
      product: "Road & Track coilovers",
      status: "removed",
      // 23:30 on Dec 3 in London is already Dec 4 in Auckland.
      removed_at: "2026-12-03T23:30:00Z",
    } as unknown as ModItem;
    for (const [timeZone, day] of [["Europe/London", "Dec 3"], ["Pacific/Auckland", "Dec 4"]] as const) {
      await act(async () => {
        root?.unmount();
        root = createRoot(host);
        root.render(
          <CarEditor details={{ car: CAR, isMain: false, held: false }} mods={{ carId: "car-1", carMake: "BMW", initialMods: [off], initialRevision: "rev-1", timeZone }} />,
        );
      });
      expect(host.textContent).toContain(`Off since ${day}`);
    }
  });

  it("while DRVN holds the car, Public is off and can't move, and the stored answer is sent unchanged", async () => {
    await draw(true);
    const pub = [...host.querySelectorAll<HTMLInputElement>('input[role="switch"]')].find((input) => input.closest(".switchrow")?.textContent?.includes("Public"))!;
    expect(pub.checked).toBe(false);
    expect(pub.disabled).toBe(true);
    type("#car-color", "Laguna Seca Blue");
    updateCar.mockResolvedValueOnce({ ok: "Changes saved." });
    await save();
    expect((updateCar.mock.calls[0][1] as FormData).get("is_public")).toBe("on");
  });
});

describe("a build line's brand (Neil's rulings of 26 December 2026)", () => {
  const brandField = () => host.querySelector<HTMLInputElement>('input[placeholder="Brand"]')!;

  it("suggests the brands with parts for sale, from one list for every line", async () => {
    await draw(false, ["Öhlins", "KW"]);
    await addLine("Road & Track coilovers");
    await addLine("V3 coilovers");
    const fields = [...host.querySelectorAll<HTMLInputElement>('input[placeholder="Brand"]')];
    expect(fields).toHaveLength(2);
    const lists = host.querySelectorAll("datalist");
    expect(lists).toHaveLength(1);
    expect(fields.map((field) => field.getAttribute("list"))).toEqual([lists[0].id, lists[0].id]);
    expect([...lists[0].querySelectorAll("option")].map((option) => option.value)).toEqual(["Öhlins", "KW"]);
  });

  it("saves a typed brand in the spelling DRVN already has", async () => {
    await draw(false, ["Öhlins", "KW"]);
    await addLine("Road & Track coilovers");
    type(`[id="${brandField().id}"]`, " ohlins ");
    saveModItems.mockResolvedValueOnce({ ok: "Build saved.", revision: "rev-2" });
    await save();
    expect(saveModItems.mock.calls[0][1]).toEqual([expect.objectContaining({ brand: "Öhlins", product: "Road & Track coilovers" })]);
    // The line shows what was saved, and nothing is left to save.
    expect(brandField().value).toBe("Öhlins");
    expect(bar().textContent).toContain("Everything is saved");
  });

  it("saves a brand nobody has listed as typed, trimmed", async () => {
    await draw(false, ["Öhlins", "KW"]);
    await addLine("Coilovers");
    type(`[id="${brandField().id}"]`, " Ohlins Racing ");
    saveModItems.mockResolvedValueOnce({ ok: "Build saved.", revision: "rev-2" });
    await save();
    expect(saveModItems.mock.calls[0][1]).toEqual([expect.objectContaining({ brand: "Ohlins Racing" })]);
  });
});

