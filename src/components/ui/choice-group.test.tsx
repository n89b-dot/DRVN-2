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

  it("keeps a row chosen inside the fold where it is, with focus on it, and the summary names it", () => {
    draw(<ChoiceGroup id="car" name="source_car_id" legend="Source car" look="rows" fold={2} options={OPTIONS} defaultValue="" />);
    const details = host.querySelector("details")!;
    act(() => {
      details.open = true;
    });
    const folded = details.querySelectorAll<HTMLInputElement>('input[type="radio"]');
    expect([...folded].map((r) => r.value)).toEqual(["c2", "c3"]);
    const c3 = folded[1];
    c3.focus();
    act(() => c3.click());
    // The same input, still inside the fold, still focused.
    expect(c3.checked).toBe(true);
    expect(c3.isConnected).toBe(true);
    expect(details.contains(c3)).toBe(true);
    expect(document.activeElement).toBe(c3);
    expect(posted()).toEqual([["source_car_id", "c3"]]);
    // Closed again, its summary says which car is chosen.
    act(() => {
      details.open = false;
    });
    expect(details.querySelector("summary")?.textContent).toBe("2 more · From my 1999 Mazda RX-7");
  });

  it("draws a row's meaning under its name before it is chosen", () => {
    draw(
      <ChoiceGroup
        id="g"
        name="grade"
        legend="Grade"
        look="rows"
        options={[
          { value: "a", label: "Grade A", meaning: "Ready to fit." },
          { value: "", label: "Not graded" },
        ]}
      />,
    );
    expect([...host.querySelectorAll(".choice__meaning")].map((m) => m.textContent)).toEqual(["Ready to fit."]);
    expect(host.querySelector(".choice__name")?.textContent).toBe("Grade A");
    // Nothing picked yet is "Not graded", whose value is "".
    expect(host.querySelector<HTMLInputElement>('input[type="radio"]:checked')?.value).toBe("");
  });

  it("is a radiogroup, so it can say it is invalid, with the error read out", () => {
    draw(<ChoiceGroup id="cat" name="category" legend="Category" options={OPTIONS.slice(1)} error="Choose a category." />);
    const group = host.querySelector("fieldset")!;
    expect(group.getAttribute("role")).toBe("radiogroup");
    expect(group.getAttribute("aria-invalid")).toBe("true");
    expect(document.getElementById(group.getAttribute("aria-labelledby")!)?.textContent).toBe("Category");
    const said = group.getAttribute("aria-describedby")!.split(" ").map((id) => document.getElementById(id)?.textContent);
    expect(said).toContain("Choose a category.");
  });

  it("disables every choice with the group", () => {
    draw(<ChoiceGroup id="c" name="condition" legend="Condition" options={OPTIONS} disabled />);
    expect([...host.querySelectorAll<HTMLInputElement>("input")].every((r) => r.disabled || r.type === "hidden")).toBe(true);
  });

  it("deals its pills out when asked to (Unfold)", () => {
    draw(<ChoiceGroup id="c" name="kind" legend="Part type" options={OPTIONS} deal />);
    expect(host.querySelector(".choicegroup__row")?.classList.contains("filters--deal")).toBe(true);
    draw(<ChoiceGroup id="c" name="kind" legend="Part type" options={OPTIONS} />);
    expect(host.querySelector(".filters--deal")).toBeNull();
  });
});
