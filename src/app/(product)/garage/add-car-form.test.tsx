// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * A dialog has one Close, the one in its corner (DESIGN.md). "Add a car"
 * used to add a Cancel beside "Add to Garage" that only closed it.
 */

vi.mock("@/features/garage/car-identity-fields", () => ({ CarIdentityFields: () => null }));
vi.mock("./actions", () => ({ createCar: vi.fn() }));

const { AddCarForm } = await import("./add-car-form");

let host: HTMLDivElement;
let root: Root | null = null;

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  // jsdom has no modal dialogs; the shared Dialog opens through showModal().
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
    this.removeAttribute("open");
  };
  host = document.createElement("div");
  document.body.append(host);
});

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  host.remove();
});

describe("Add a car", () => {
  it("opens in the centre with Add to Garage and one Close", () => {
    act(() => {
      root = createRoot(host);
      root.render(<AddCarForm />);
    });
    act(() => host.querySelector<HTMLButtonElement>("button")!.click());
    const dialog = host.querySelector("dialog[open]")!;
    expect(dialog.className).toContain("sheetwrap--center");
    expect([...dialog.querySelectorAll("button")].map((b) => b.getAttribute("aria-label") ?? b.textContent?.trim())).toEqual([
      "Add to Garage",
      "Close Add a car",
    ]);
  });
});
