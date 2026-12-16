// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { ChoiceGroup } from "./choice-group";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const OPTIONS = [
  { value: "", label: "Bought spare" },
  { value: "c1", label: "From my 2024 Lotus Emira" },
  { value: "c2", label: "From my 2004 Honda S2000" },
  { value: "c3", label: "From my 1999 Mazda RX-7" },
];

let root: Root | null = null;
let host: HTMLFormElement;
beforeEach(() => {
  host = document.createElement("form");
  document.body.append(host);
});
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  host.remove();
});

const draw = (node: React.ReactNode) => act(() => {
  root = createRoot(host);
  root.render(node);
});
const posted = () => [...new FormData(host).entries()].map(([k, v]) => [k, String(v)]);

describe("ChoiceGroup (Tuner 6.3d)", () => {
  it("is a radio group named by its legend, the chosen pill marked, the id on the chosen radio", () => {
    draw(<ChoiceGroup id="car" name="source_car_id" legend="Source car" options={OPTIONS} defaultValue="c2" />);
    expect(host.querySelector("legend")?.textContent).toBe("Source car");
    const radios = [...host.querySelectorAll<HTMLInputElement>('input[type="radio"]')];
    expect(radios.map((r) => r.name)).toEqual(Array(4).fill("source_car_id"));
    expect(radios.find((r) => r.checked)?.value).toBe("c2");
    expect(host.querySelector("#car")).toBe(radios[2]);
    expect(host.querySelectorAll(".is-on")).toHaveLength(1);
    expect(posted()).toEqual([["source_car_id", "c2"]]);
  });

  it("posts the name with an empty value when nothing is chosen, as a select does", () => {
    draw(<ChoiceGroup id="cat" name="category" legend="Category" options={OPTIONS.slice(1)} />);
    expect(posted()).toEqual([["category", ""]]);
    expect(host.querySelector("#cat")).toBe(host.querySelector('input[type="radio"]'));
  });

  it("chooses on a press and tells the form", () => {
    const seen: string[] = [];
    draw(<ChoiceGroup id="car" name="source_car_id" legend="Source car" options={OPTIONS} defaultValue="" onChange={(v) => seen.push(v)} />);
    act(() => host.querySelectorAll<HTMLInputElement>('input[type="radio"]')[1].click());
    expect(seen).toEqual(["c1"]);
    expect(posted()).toEqual([["source_car_id", "c1"]]);
  });

  it("folds rows past `fold`, never the chosen one", () => {
    draw(<ChoiceGroup id="car" name="source_car_id" legend="Source car" look="rows" fold={2} options={OPTIONS} defaultValue="c3" />);
    const details = host.querySelector("details");
    expect(details?.querySelector("summary")?.textContent).toBe("1 more");
    // In view: the first two and the chosen one; folded: c2.
    const inView = [...host.querySelectorAll<HTMLInputElement>('.choicegroup > .choicegroup__row input')].map((r) => r.value);
    expect(inView).toEqual(["", "c1", "c3"]);
    expect([...details!.querySelectorAll<HTMLInputElement>("input")].map((r) => r.value)).toEqual(["c2"]);
  });

  it("disables every choice with the group", () => {
    draw(<ChoiceGroup id="c" name="condition" legend="Condition" options={OPTIONS} disabled />);
    expect([...host.querySelectorAll<HTMLInputElement>("input")].every((r) => r.disabled || r.type === "hidden")).toBe(true);
  });
});
