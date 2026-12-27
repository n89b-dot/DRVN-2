// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * A list's sort (the interaction review's B15): one dropdown, named by the
 * word beside it, that goes to the chosen order's address.
 */

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

const { SortDropdown } = await import("./sort-dropdown");

const OPTIONS = [
  { value: "newest", label: "Newest", href: "/saved" },
  { value: "price", label: "Price: low to high", href: "/saved?sort=price" },
];

let container: HTMLDivElement;
let root: Root | null = null;

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement("div");
  document.body.append(container);
  push.mockClear();
});

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  container.remove();
});

function draw(value: string) {
  root = createRoot(container);
  act(() => root!.render(<SortDropdown value={value} options={OPTIONS} />));
  return container.querySelector("select")!;
}

function choose(select: HTMLSelectElement, value: string) {
  act(() => {
    select.value = value;
    select.dispatchEvent(new Event("change", { bubbles: true }));
  });
}

describe("SortDropdown", () => {
  it("is a dropdown named by the word beside it, showing the order the list is in", () => {
    const select = draw("price");
    const label = container.querySelector("label")!;
    expect(label.textContent).toBe("Sort");
    expect(label.htmlFor).toBe(select.id);
    expect(select.value).toBe("price");
    expect(select.className).toContain("sortsel");
    expect([...select.options].map((option) => option.text)).toEqual(["Newest", "Price: low to high"]);
  });

  it("goes to the chosen order's address", () => {
    choose(draw("newest"), "price");
    expect(push).toHaveBeenCalledWith("/saved?sort=price");
  });

  it("goes nowhere for the order it is already in", () => {
    choose(draw("newest"), "newest");
    expect(push).not.toHaveBeenCalled();
  });
});
