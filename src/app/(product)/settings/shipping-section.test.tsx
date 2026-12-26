// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const save = vi.hoisted(() => vi.fn());
vi.mock("@/features/commerce/fulfillment-actions", () => ({ saveFulfillmentProfile: save }));

import { ShippingSection, type ShippingProfileValues } from "./shipping-section";

const SAVED: ShippingProfileValues = {
  ship_from_name: "Dana Rossi",
  company: "",
  street1: "1 Old Road",
  street2: "",
  city: "Austin",
  state: "TX",
  postal_code: "78701",
  country: "US",
  phone: "",
  default_handling_days: 2,
  verified: false,
};

let root: Root;
let host: HTMLDivElement;

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.stubGlobal("requestAnimationFrame", (run: FrameRequestCallback) => {
    run(0);
    return 0;
  });
  save.mockReset();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

const field = (name: string) => host.querySelector<HTMLInputElement>(`input[name="${name}"]:not([type=hidden])`)!;
const type = (name: string, value: string) =>
  act(() => {
    const input = field(name);
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
const press = () =>
  act(async () => {
    host.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
  });

describe("Settings, the ship-from address", () => {
  it("keeps everything typed when the save is refused", async () => {
    save.mockResolvedValue({ error: "That address doesn't look deliverable — double-check it." });
    act(() => root.render(<ShippingSection initial={SAVED} integratedShipping />));
    type("street1", "99 New Street");
    type("city", "Dallas");
    type("postal_code", "75201");
    await press();
    expect(save).toHaveBeenCalledTimes(1);
    expect(host.textContent).toContain("That address doesn't look deliverable");
    expect(field("street1").value).toBe("99 New Street");
    expect(field("city").value).toBe("Dallas");
    expect(field("postal_code").value).toBe("75201");
  });

  it("says a missing field under it, in the server's words, and sends nothing", async () => {
    act(() => root.render(<ShippingSection initial={SAVED} integratedShipping />));
    type("city", "");
    type("postal_code", "");
    type("default_handling_days", "30");
    await press();
    expect(save).not.toHaveBeenCalled();
    expect(host.querySelector("#ship-from-city-err")?.textContent).toBe("City is required.");
    expect(host.querySelector("#ship-from-postcode-err")?.textContent).toBe("ZIP code is required.");
    expect(host.querySelector("#ship-handling-err")?.textContent).toBe("Handling time must be between 1 and 10 days.");
    expect(document.activeElement).toBe(field("city"));
  });
});
