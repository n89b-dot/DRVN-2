// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * R-audit-buybar: the phone's sticky buy bar used to open a new offer even
 * when the buyer already had a live one on the part. It now does what the
 * desktop controls do — show the existing offer.
 */

vi.mock("@/features/commerce/actions", () => ({
  addToCart: vi.fn(),
  buyNow: vi.fn(),
  makeOffer: vi.fn(),
}));
vi.mock("./negotiate-for-me", () => ({ NegotiateForMe: () => null }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  unstable_rethrow: () => {},
}));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const { PurchaseActions } = await import("./purchase-actions");

let root: Root | null = null;
let host: HTMLDivElement;

function render(
  myOffer: { id: string; amountCents: number; counterCents: number | null } | null,
  shipping: { shippingCents?: number; shippingMode?: string } = {}
) {
  act(() => {
    root ??= createRoot(host);
    root.render(
      <PurchaseActions
        listingId="listing-1"
        isLoggedIn
        isOwn={false}
        isActive
        paymentsLive={false}
        priceCents={20000}
        shippingCents={shipping.shippingCents ?? 1500}
        shippingMode={shipping.shippingMode}
        myOffer={myOffer}
      />
    );
  });
}

const buybar = () => {
  const bar = host.querySelector('[data-testid="buy-bar"]');
  if (!bar) throw new Error("No buy bar");
  return bar;
};
// jsdom has no modal dialogs; the shared Dialog opens through showModal().
const showModal = vi.fn(function (this: HTMLDialogElement) {
  this.setAttribute("open", "");
});

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  showModal.mockClear();
  HTMLDialogElement.prototype.showModal = showModal;
  HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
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

it("R-audit-buybar: with a live offer, the phone bar shows that offer instead of opening a new one", () => {
  render({ id: "offer-1", amountCents: 17500, counterCents: null });

  const link = buybar().querySelector<HTMLAnchorElement>('a[href="/offers/offer-1"]');
  expect(link).not.toBeNull();
  expect(link?.getAttribute("aria-label")).toBe("You offered $175 — view offer");
  // No control in the bar opens the offer form.
  expect([...buybar().querySelectorAll("button")].map((b) => b.textContent)).not.toContain("Offer");
});

it("R-audit-buybar: a countered offer reads as countered in the phone bar", () => {
  render({ id: "offer-1", amountCents: 17500, counterCents: 19000 });

  const link = buybar().querySelector<HTMLAnchorElement>('a[href="/offers/offer-1"]');
  expect(link?.textContent).toBe("Countered");
  expect(link?.getAttribute("aria-label")).toBe("Seller countered $190 — view offer");
});

it("with no offer yet, the phone bar's Offer opens the offer form as before", () => {
  render(null);

  const offer = [...buybar().querySelectorAll("button")].find((b) => b.textContent === "Offer");
  expect(offer).toBeDefined();
  expect(buybar().querySelector('a[href^="/offers/"]')).toBeNull();
  act(() => offer?.click());
  expect(showModal).toHaveBeenCalled();
});

describe("the buy bar's shipping line (review item 6)", () => {
  it("DRVN Shipping is worked out at checkout, never included", () => {
    render(null, { shippingCents: 0, shippingMode: "drvn" });
    expect(buybar().textContent).toContain("Shipping calculated at checkout");
    expect(buybar().textContent).not.toContain("Shipping included");
  });

  it("flat shipping says its figure, and flat at nothing is included", () => {
    render(null, { shippingCents: 1500, shippingMode: "flat" });
    expect(buybar().textContent).toContain("+ $15 shipping");
    render(null, { shippingCents: 0, shippingMode: "flat" });
    expect(buybar().textContent).toContain("Shipping included");
  });
});

describe("DRVN Shipping takes no offers (round 9, 6)", () => {
  const buttons = () => [...host.querySelectorAll("button")].map((b) => b.textContent);

  it("neither the page nor the phone bar offers to make one, and it says why", () => {
    render(null, { shippingCents: 0, shippingMode: "drvn" });
    expect(buttons()).not.toContain("Make an offer");
    expect([...buybar().querySelectorAll("button")].map((b) => b.textContent)).not.toContain("Offer");
    expect(host.textContent).toContain("Offers aren't taken on DRVN Shipping yet");
    // Buy now and Add to cart still work.
    expect(buttons()).toEqual(expect.arrayContaining(["Buy now", "Add to cart"]));
  });

  it("a link back from sign-in to make an offer doesn't open the form", () => {
    act(() => {
      root ??= createRoot(host);
      root.render(
        <PurchaseActions
          listingId="listing-1"
          isLoggedIn
          isOwn={false}
          isActive
          paymentsLive={false}
          priceCents={20000}
          shippingCents={0}
          shippingMode="drvn"
          resumeAction="offer"
        />
      );
    });
    expect(showModal).not.toHaveBeenCalled();
  });

  it("an offer already made on it is still shown", () => {
    render({ id: "offer-1", amountCents: 17500, counterCents: null }, { shippingCents: 0, shippingMode: "drvn" });
    expect(host.querySelector('a[href="/offers/offer-1"]')).not.toBeNull();
  });
});

describe("the phone bar waits until Buy now has gone up past the top (mockup comparison, part page)", () => {
  type Seen = { isIntersecting: boolean; boundingClientRect: { top: number } };
  let report: ((entries: Seen[]) => void) | null = null;
  const real = globalThis.IntersectionObserver;

  beforeEach(() => {
    report = null;
    globalThis.IntersectionObserver = class {
      constructor(callback: (entries: Seen[]) => void) {
        report = callback;
      }
      observe() {}
      disconnect() {}
    } as unknown as typeof IntersectionObserver;
  });
  afterEach(() => {
    globalThis.IntersectionObserver = real;
  });

  const tucked = () => buybar().getAttribute("data-hidden") === "true";

  it("is tucked while Buy now is still below the screen, and on it", () => {
    render(null);
    act(() => report?.([{ isIntersecting: false, boundingClientRect: { top: 900 } }]));
    expect(tucked()).toBe(true);
    act(() => report?.([{ isIntersecting: true, boundingClientRect: { top: 400 } }]));
    expect(tucked()).toBe(true);
  });

  it("comes up once Buy now has scrolled off the top, and goes when it is back", () => {
    render(null);
    act(() => report?.([{ isIntersecting: false, boundingClientRect: { top: -120 } }]));
    expect(tucked()).toBe(false);
    act(() => report?.([{ isIntersecting: true, boundingClientRect: { top: 200 } }]));
    expect(tucked()).toBe(true);
  });

  it("Buy now is the large pill", () => {
    render(null);
    const buy = [...host.querySelectorAll("button")].find((b) => b.textContent === "Buy now");
    expect(buy?.className).toContain("btn--l");
  });
});
