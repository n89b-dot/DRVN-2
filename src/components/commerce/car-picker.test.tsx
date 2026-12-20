// @vitest-environment jsdom
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { CarList } from "@/lib/vehicles/car-list";
import { searchCars } from "@/lib/vehicles/search";

import { CarPicker, type CarChoice } from "./car-picker";

const MAKES = [
  { id: 1, name: "BMW", popular: 1 },
  { id: 2, name: "Hyundai", popular: 2 },
  { id: 3, name: "Lancia" },
  { id: 4, name: "Volkswagen", popular: 3 },
];
const MODELS = [
  { id: 10, make_id: 4, name: "Scirocco" },
  { id: 11, make_id: 4, name: "Golf R" },
  { id: 12, make_id: 4, name: "Golf", aliases: ["Rabbit"] },
  { id: 20, make_id: 2, name: "Genesis Coupe" },
];
const list: CarList = {
  makes: async () => MAKES,
  models: async (makeId) => MODELS.filter((model) => model.make_id === makeId),
  search: async (query) => searchCars(new Map(MAKES.map((make) => [make.id, make.name])), MODELS, query),
};
const GOLF: CarChoice = { listed: true, makeId: 4, make: "Volkswagen", modelId: 12, model: "Golf" };

let host: HTMLDivElement;
let root: Root;
const changes = vi.fn<(choice: CarChoice | null, year: number | null) => void>();

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.useFakeTimers();
  changes.mockReset();
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.useRealTimers();
});

function Harness({ initial = null, ...rest }: { initial?: CarChoice | null } & Partial<Parameters<typeof CarPicker>[0]>) {
  const [value, setValue] = useState<CarChoice | null>(initial);
  return (
    <>
      <CarPicker
        id="car"
        list={list}
        {...rest}
        value={value}
        onChange={(choice, year) => {
          changes(choice, year);
          setValue(choice);
        }}
      />
      <button type="button">After</button>
    </>
  );
}
const settle = () => act(async () => void (await vi.advanceTimersByTimeAsync(300)));
const draw = async (props: Partial<Parameters<typeof Harness>[0]> = {}) => {
  await act(async () => root.render(<Harness {...props} />));
  await settle();
};
const field = () => host.querySelector<HTMLInputElement>('[role="combobox"]')!;
const options = () => [...host.querySelectorAll<HTMLElement>('[role="option"]')];
const said = () => options().map((option) => option.textContent);
const button = (name: string) => [...host.querySelectorAll("button")].find((each) => (each.getAttribute("aria-label") ?? each.textContent) === name)!;
const type = async (words: string) => {
  await act(async () => {
    field().focus();
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(field(), words);
    field().dispatchEvent(new Event("input", { bubbles: true }));
  });
  await settle();
};
const key = async (name: string) => {
  const event = new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true });
  await act(async () => void document.activeElement!.dispatchEvent(event));
  await settle();
  return event;
};
const press = async (element: HTMLElement) => {
  await act(async () => element.click());
  await settle();
};

describe("choosing a car", () => {
  it("opens on the popular makes, with every make behind one line", async () => {
    await draw();
    expect(field().getAttribute("aria-expanded")).toBe("false");
    await act(async () => field().focus());
    expect(field().getAttribute("aria-expanded")).toBe("true");
    expect(said()).toEqual(["BMW", "Hyundai", "Volkswagen", "Show every make"]);
    // Opened only: Enter chooses nothing until an arrow moves into the list.
    expect(field().hasAttribute("aria-activedescendant")).toBe(false);
    await press(options()[3]);
    expect(changes).not.toHaveBeenCalled();
    expect(said()).toEqual(["BMW", "Hyundai", "Volkswagen", "BMW", "Hyundai", "Lancia", "Volkswagen"]);
    // Closed and opened again, it is short again.
    await key("Escape");
    await act(async () => field().click());
    expect(said()).toEqual(["BMW", "Hyundai", "Volkswagen", "Show every make"]);
  });

  it("shows a long make's popular models first, and by keyboard goes on into the rest", async () => {
    const models = async () => [...MODELS.slice(0, 3).map((model) => ({ ...model, popular: model.name === "Golf" ? 1 : undefined })), { id: 13, name: "19 E" }];
    await draw({ list: { ...list, models }, initial: { ...GOLF, modelId: null, model: null } as CarChoice });
    await act(async () => field().focus());
    await settle();
    expect(said()).toEqual(["Golf", "Show every Volkswagen model"]);
    await key("ArrowDown");
    await key("ArrowDown");
    await key("Enter");
    // A to Z, the names that start with a number last.
    expect(said()).toEqual(["Golf", "Golf", "Golf R", "Scirocco", "19 E"]);
    expect(document.getElementById(field().getAttribute("aria-activedescendant")!)?.textContent).toBe("Golf");
  });

  it("takes the make, then its models in order, then closes", async () => {
    await draw();
    await act(async () => field().focus());
    await press(options()[2]);
    expect(changes).toHaveBeenLastCalledWith({ listed: true, makeId: 4, make: "Volkswagen", modelId: null, model: null }, null);
    expect(said()).toEqual(["Golf", "Golf R", "Scirocco"]);
    await press(options()[1]);
    expect(changes).toHaveBeenLastCalledWith({ listed: true, makeId: 4, make: "Volkswagen", modelId: 11, model: "Golf R" }, null);
    expect(field().getAttribute("aria-expanded")).toBe("false");
    expect(button("Golf R, change the model")).toBeTruthy();
  });

  it("finds makes and models together as someone types, with the year", async () => {
    await draw();
    await type("2013 genesis coupe");
    expect(said()).toEqual(["Hyundai Genesis Coupe"]);
    expect(document.getElementById(field().getAttribute("aria-activedescendant")!)?.textContent).toBe("Hyundai Genesis Coupe");
    await key("Enter");
    expect(changes).toHaveBeenLastCalledWith({ listed: true, makeId: 2, make: "Hyundai", modelId: 20, model: "Genesis Coupe" }, 2013);
    await draw();
  });

  it("Enter waits for what was typed, not the answer before it", async () => {
    await draw();
    await type("golf");
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(field(), "golf r");
      field().dispatchEvent(new Event("input", { bubbles: true }));
    });
    const event = new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true });
    await act(async () => void field().dispatchEvent(event));
    expect(event.defaultPrevented).toBe(true);
    expect(changes).not.toHaveBeenCalled();
    await settle();
    await key("Enter");
    expect(changes.mock.lastCall?.[0]).toMatchObject({ model: "Golf R" });
  });

  it("moves with the arrows and ends the list at its ends", async () => {
    await draw({ initial: { ...GOLF, modelId: null, model: null } as CarChoice });
    await act(async () => field().focus());
    await settle();
    for (let i = 0; i < 5; i += 1) await key("ArrowDown");
    expect(document.getElementById(field().getAttribute("aria-activedescendant")!)?.textContent).toBe("Scirocco");
    for (let i = 0; i < 5; i += 1) await key("ArrowUp");
    expect(document.getElementById(field().getAttribute("aria-activedescendant")!)?.textContent).toBe("Golf");
  });

  it("keeps the car it was when a change is left without choosing", async () => {
    await draw({ initial: GOLF });
    await press(button("Golf, change the model"));
    expect(said()).toEqual(["Golf", "Golf R", "Scirocco"]);
    const escape = await key("Escape");
    expect(escape.defaultPrevented).toBe(true);
    expect(changes).not.toHaveBeenCalled();
    expect(button("Golf, change the model")).toBeTruthy();
    // Closed, Escape is the sheet's again.
    expect((await key("Escape")).defaultPrevented).toBe(false);

    await press(button("Volkswagen, change the make"));
    expect(said()).toContain("Show every make");
    await act(async () => button("After").focus());
    expect(button("Golf, change the model")).toBeTruthy();
  });

  it("shows a saved car the list no longer offers as chosen, and lets it be changed", async () => {
    await draw({ initial: { listed: true, makeId: 4, make: "Volkswagen", modelId: 99, model: "Golf III" } });
    expect(button("Golf III, change the model")).toBeTruthy();
    expect(changes).not.toHaveBeenCalled();
    await press(button("Golf III, change the model"));
    expect(said()).not.toContain("Golf III");
    expect(said()).toContain("Golf");
    await press(options()[said().indexOf("Golf")]);
    expect(changes).toHaveBeenLastCalledWith(expect.objectContaining({ modelId: 12 }), null);
  });

  it("Backspace in an empty field steps back, and the cross clears", async () => {
    await draw({ initial: GOLF });
    await act(async () => field().focus());
    await key("Backspace");
    expect(said()).toEqual(["Golf", "Golf R", "Scirocco"]);
    await key("Backspace");
    expect(said()).toContain("Show every make");
    await key("Escape");
    await press(button("Clear Volkswagen Golf"));
    expect(changes).toHaveBeenLastCalledWith(null, null);
  });

  it("takes a make alone where that will do", async () => {
    await draw({ anyModel: true, initial: { ...GOLF, modelId: null, model: null } as CarChoice });
    await act(async () => field().focus());
    await settle();
    expect(said()[0]).toBe("Any Volkswagen");
    await press(options()[0]);
    expect(changes).toHaveBeenLastCalledWith({ listed: true, makeId: 4, make: "Volkswagen", modelId: null, model: null }, null);
    expect(field().getAttribute("aria-expanded")).toBe("false");
  });

  it("keeps the focus where it is when the list or its last line is pressed, as Safari focuses no button", async () => {
    await draw({ unlisted: { action: "My car isn’t listed" } });
    await act(async () => field().focus());
    const moved = button("My car isn’t listed").dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true }));
    expect(moved).toBe(false);
  });

  it("types a car that isn't listed, with no ids, and goes back to the list", async () => {
    await draw({ unlisted: { action: "My car isn’t listed", hint: "Type it." } });
    await type("vw corrado");
    expect(host.textContent).toContain("Nothing in the list matches “vw corrado”.");
    await press(button("My car isn’t listed"));
    expect(changes).toHaveBeenLastCalledWith({ listed: false, make: "Volkswagen", model: "corrado" }, null);
    expect(document.activeElement?.id).toBe("car-model");
    await press(button("Choose from the list instead"));
    expect(changes).toHaveBeenLastCalledWith(null, null);
    expect(field().value).toBe("Volkswagen corrado");
    expect(document.activeElement).toBe(field());
  });

  it("offers typing only where it is asked for", async () => {
    await draw();
    await type("autozam");
    expect(host.textContent).not.toContain("isn’t listed");
  });

  it("is open before it is pressed when asked, and stays open", async () => {
    await draw({ startOpen: true });
    expect(options().length).toBeGreaterThan(0);
    expect(document.activeElement).not.toBe(field());
    await act(async () => button("After").focus());
    expect(options().length).toBeGreaterThan(0);
  });

  it("leaves Escape to its sheet when the list is always open and nothing is typed", async () => {
    await draw({ startOpen: true });
    // A sheet puts the focus in its first field as it opens, which is a press.
    await act(async () => (field().focus(), field().click()));
    expect((await key("Escape")).defaultPrevented).toBe(false);
    // Something to undo first: the words, then the long list.
    await type("gol");
    expect((await key("Escape")).defaultPrevented).toBe(true);
    expect(field().value).toBe("");
    expect((await key("Escape")).defaultPrevented).toBe(false);
    await press(options()[said().indexOf("Show every make")]);
    expect((await key("Escape")).defaultPrevented).toBe(true);
    expect(said()).toContain("Show every make");
    expect((await key("Escape")).defaultPrevented).toBe(false);
  });

  it("fills the year drawn beside the car from what was typed", async () => {
    const one = vi.fn();
    await draw({ year: { kind: "one", value: null, onChange: one } });
    await type("2013 genesis coupe");
    await key("Enter");
    expect(one).toHaveBeenCalledExactlyOnceWith(2013);
  });

  it("as one of several rows, chooses the same way, with a first and last year", async () => {
    const range = vi.fn();
    const remove = vi.fn();
    await draw({ layout: "row", label: "Car 2", year: { kind: "range", from: 2010, to: null, onChange: range }, onRemove: remove, unlisted: { action: "My car isn’t listed" } });
    await act(async () => field().focus());
    expect(said()).toEqual(["BMW", "Hyundai", "Volkswagen", "Show every make"]);
    expect(button("My car isn’t listed")).toBeTruthy();
    await type("2013 genesis coupe");
    await key("Enter");
    expect(range).toHaveBeenCalledExactlyOnceWith(2013, 2013);
    const last = host.querySelector<HTMLInputElement>('[aria-label="Car 2, last year"]')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(last, "20x16");
      last.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(range).toHaveBeenLastCalledWith(2010, 2016);
    await press(button("Remove Car 2"));
    expect(remove).toHaveBeenCalledOnce();
  });

  it("says when the list can't be loaded, and tries again", async () => {
    const makes = vi.fn<CarList["makes"]>().mockRejectedValueOnce(new Error("503")).mockResolvedValue(MAKES);
    await draw({ list: { ...list, makes }, startOpen: true });
    expect(host.querySelector('[role="alert"]')?.textContent).toContain("couldn’t be loaded");
    await press(button("Try again"));
    expect(said()).toContain("Volkswagen");
  });
});
