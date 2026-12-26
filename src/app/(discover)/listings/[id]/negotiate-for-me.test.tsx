// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * "Negotiate for me" sits in the offer dialog, which has one Close, the one
 * in its corner (DESIGN.md). The form used to add a Cancel beside "Start
 * negotiating" that only closed the dialog.
 */

vi.mock("next/navigation", () => ({ unstable_rethrow: () => {} }));
vi.mock("@/features/agent/actions", () => ({ startBuyerAgent: vi.fn() }));

const { NegotiateForMe } = await import("./negotiate-for-me");

let host: HTMLDivElement;
let root: Root | null = null;

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement("div");
  document.body.append(host);
});

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  host.remove();
});

describe("Negotiate for me", () => {
  it("has one button, the one that starts it", () => {
    act(() => {
      root = createRoot(host);
      root.render(<NegotiateForMe listingId="listing-1" priceCents={100000} shippingCents={2500} />);
    });
    expect([...host.querySelectorAll("button")].map((b) => b.textContent?.trim())).toEqual(["Start negotiating"]);
  });
});
