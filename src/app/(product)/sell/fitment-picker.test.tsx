// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/vehicles/car-list", () => ({
  servedCarList: {
    makes: async () => [{ id: 1, name: "Ford", popular: 1 }],
    models: async () => [{ id: 10, name: "Focus", popular: 1 }, { id: 11, name: "Focus RS", popular: 2 }],
    search: async () => ({ cars: [], year: null }),
  },
}));

import { FitmentPicker, MAX_FITMENT_ROWS, type FitmentRow } from "./fitment-picker";

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const draw = (props: Parameters<typeof FitmentPicker>[0]) => act(async () => root.render(<FitmentPicker {...props} />));
const posts = (): FitmentRow[] => JSON.parse(host.querySelector<HTMLInputElement>('input[name="fitments"]')!.value);
const named = (name: string) => [...host.querySelectorAll<HTMLElement>("button, [role=option]")].find((each) => (each.getAttribute("aria-label") ?? each.textContent) === name);
const press = (name: string) => act(async () => named(name)!.click());
const FOCUS = { make: "Ford", model: "Focus", year_start: 2012, year_end: 2018, catalog_make_id: 1, catalog_model_id: 10 };

describe("what a part fits", () => {
  it("draws a listed car as chosen and one that isn't listed as typed, and posts both as they were", async () => {
    const typed = { make: "Lada", model: "Niva", year_start: null, year_end: null };
    await draw({ initial: [FOCUS, typed] });
    expect(named("Focus, change the model")).toBeDefined();
    expect([...host.querySelectorAll<HTMLInputElement>('[role="group"][aria-label="Car 2"] input')].map((field) => field.value)).toEqual(["Lada", "Niva"]);
    expect(posts()).toEqual([FOCUS, typed]);
  });

  it("adds a car from the list, and leaves out a row with no model yet, saying so", async () => {
    const count = vi.fn();
    await draw({ initial: [], onCountChange: count });
    await press("+ Add a car it fits");
    await press("Ford");
    expect(posts()).toEqual([]);
    expect(host.textContent).toContain("It needs its model too, or it isn’t saved.");
    await press("Focus RS");
    expect(posts()).toEqual([{ make: "Ford", model: "Focus RS", year_start: null, year_end: null, catalog_make_id: 1, catalog_model_id: 11 }]);
    expect(count.mock.calls.map(([n]) => n)).toEqual([0, 1]);
  });

  it("says a row was changed when its model is swapped for another, and not when it is only drawn", async () => {
    const edit = vi.fn();
    const count = vi.fn();
    await draw({ initial: [FOCUS], onEdit: edit, onCountChange: count });
    expect(edit).not.toHaveBeenCalled();
    await press("Focus, change the model");
    await press("Focus RS");
    expect(posts()[0]).toMatchObject({ model: "Focus RS", catalog_model_id: 11 });
    // The count never moved, so the count alone would have missed it.
    expect(count.mock.calls.map(([n]) => n)).toEqual([1]);
    expect(edit).toHaveBeenCalled();
  });

  it("does not call a row with only its make an edit: nothing posted has changed", async () => {
    const edit = vi.fn();
    await draw({ initial: [FOCUS], onEdit: edit });
    await press("+ Add a car it fits");
    await press("Ford");
    expect(posts()).toEqual([FOCUS]);
    expect(edit).not.toHaveBeenCalled();
  });

  it("offers the car the part came off once, with its year, and takes a row away", async () => {
    await draw({ initial: [], suggestion: { make: "Ford", model: "Focus", year: 2014, label: "2014 Ford Focus", catalog_make_id: 1, catalog_model_id: 10 } });
    await press("+ Add the 2014 Ford Focus");
    expect(posts()).toEqual([{ ...FOCUS, year_start: 2014, year_end: 2014 }]);
    expect(named("+ Add the 2014 Ford Focus")).toBeUndefined();
    await press("Remove Car 1");
    expect(posts()).toEqual([]);
  });

  it("stops at ten", async () => {
    await draw({ initial: Array.from({ length: MAX_FITMENT_ROWS }, (_, n) => ({ ...FOCUS, year_start: 2000 + n })) });
    expect(named("+ Add a car it fits")).toBeUndefined();
  });
});
