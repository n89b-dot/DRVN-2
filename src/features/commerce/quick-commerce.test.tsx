// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** Add to cart on a part card says a failure where a phone sees it, and is
 *  read out, with the button left to try again (round 9, finding 4). */

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const { addToCart } = vi.hoisted(() => ({ addToCart: vi.fn() }));
vi.mock("./actions", () => ({ addToCart }));

const { ListingCartButton } = await import("./quick-commerce");

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  vi.clearAllMocks();
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  document.body.innerHTML = "";
});

const press = async () => {
  await act(async () => {
    host.querySelector("button")!.click();
  });
};

describe("Add to cart on a card", () => {
  it("says why it failed in a toast that is read out, and names the button for trying again", async () => {
    addToCart.mockResolvedValue({ error: "This part is no longer for sale." });
    act(() => root.render(<ListingCartButton listingId="l1" title="KW V3 kit" />));
    await press();
    const toast = document.querySelector("output.toast");
    expect(toast?.textContent).toBe("This part is no longer for sale.");
    expect(toast?.getAttribute("aria-live")).toBe("polite");
    const button = host.querySelector("button")!;
    expect(button.getAttribute("aria-label")).toBe("Couldn't add KW V3 kit — try again");
    expect(button.disabled).toBe(false);
  });

  it("tries again from the same button", async () => {
    addToCart.mockResolvedValueOnce({ error: "Couldn't add that just now — try again." }).mockResolvedValueOnce({ ok: true });
    act(() => root.render(<ListingCartButton listingId="l1" title="KW V3 kit" />));
    await press();
    await press();
    expect(addToCart).toHaveBeenCalledTimes(2);
    expect(host.querySelector('a[href="/cart"]')).not.toBeNull();
  });
});
