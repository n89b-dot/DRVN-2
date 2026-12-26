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

/**
 * One money field: the first offer is typed into the large field the asking
 * price and a counter-offer use, is read as it is written, says its range
 * under the field, and its button names the amount it will send.
 */
describe("the first offer is the one money field", () => {
  const openOffer = (floor: number | null = null, from: "page" | "bar" = "page") => {
    act(() => {
      root ??= createRoot(host);
      root.render(
        <PurchaseActions listingId="listing-1" isLoggedIn isOwn={false} isActive paymentsLive={false} priceCents={120000} shippingCents={1500} offerFloorCents={floor} />
      );
    });
    const opener =
      from === "bar"
        ? [...buybar().querySelectorAll("button")].find((b) => b.textContent === "Offer")
        : [...host.querySelectorAll("button")].find((b) => b.textContent === "Make an offer");
    act(() => opener!.click());
  };
  const amount = () => host.querySelector<HTMLInputElement>('input[name="amount"]')!;
  const type = (value: string) =>
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(amount(), value);
      amount().dispatchEvent(new Event("input", { bubbles: true }));
    });
  const sendButton = () => amount().closest("form")!.querySelector<HTMLButtonElement>('button[type="submit"]')!;
  const send = async () => {
    await act(async () => {
      amount().closest("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
      await Promise.resolve();
    });
  };
  const makeOffer = async () => vi.mocked((await import("@/features/commerce/actions")).makeOffer);

  beforeEach(async () => {
    (await makeOffer()).mockReset().mockResolvedValue({ ok: "Offer sent — track it in Offers." });
  });

  it("is the large money field, and holds text so a comma can be typed", () => {
    openOffer();
    expect(amount().closest(".ctl__prefix")?.className).toContain("ctl__prefix--money");
    expect(amount().type).toBe("text");
    expect(amount().inputMode).toBe("decimal");
  });

  it("opens from the phone's buy bar onto the same field", () => {
    openOffer(null, "bar");
    expect(showModal).toHaveBeenCalled();
    expect(amount().closest(".ctl__prefix")?.className).toContain("ctl__prefix--money");
  });

  it("says its range in words under the field: the asking price, and the minimum only when the seller shows it", () => {
    openOffer();
    expect(host.textContent).toContain("Up to the asking price of $1,200. You get 3 offers on this part");
    expect(host.textContent).not.toContain("Offers accepted from");
    openOffer(90000);
    expect(host.textContent).toContain("Offers accepted from $900, up to the asking price of $1,200. You get 3 offers on this part");
  });

  it("names the amount on its button once one is typed, however it is written", () => {
    openOffer();
    expect(sendButton().textContent).toBe("Send offer");
    type("$1,100");
    expect(sendButton().textContent).toBe("Send offer of $1,100");
    type("1100.50");
    expect(sendButton().textContent).toBe("Send offer of $1,100.50");
    type("12,50");
    expect(sendButton().textContent).toBe("Send offer");
    type("0");
    expect(sendButton().textContent).toBe("Send offer");
  });

  it("sends an amount written with a dollar sign and a comma", async () => {
    const sent = await makeOffer();
    openOffer();
    type("$1,100");
    await send();
    expect(sent).toHaveBeenCalledTimes(1);
    expect((sent.mock.calls[0][1] as FormData).get("amount")).toBe("$1,100");
  });

  it("refuses text that isn't an amount with the reason, before anything is sent", async () => {
    const sent = await makeOffer();
    openOffer();
    type("12,50");
    await send();
    expect(sent).not.toHaveBeenCalled();
    expect(host.querySelector('[role="alert"]')?.textContent ?? host.textContent).toContain("A comma only marks thousands, as in 1,250. For cents, use a point, as in 12.50.");
    // Typing again clears it.
    type("1,250");
    expect(host.textContent).not.toContain("A comma only marks thousands");
  });

  it("refuses an offer above the asking price before anything is sent, in the server's own words", async () => {
    const sent = await makeOffer();
    openOffer();
    type("1,300");
    await send();
    expect(sent).not.toHaveBeenCalled();
    expect(host.textContent).toContain("That's above the asking price — buy it now instead.");
  });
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

describe("the phone bar is tucked only while the page's own Buy now is whole on screen (part page)", () => {
  // Where the actions' bottom edge sits, as the page scrolls. The block is
  // 120 tall and Buy now is its first 56.
  let bottom = 0;
  const realDiv = HTMLDivElement.prototype.getBoundingClientRect;
  const realButton = HTMLButtonElement.prototype.getBoundingClientRect;
  const rect = (top: number, height: number) => ({ top, bottom: top + height, left: 0, right: 0, width: 0, height, x: 0, y: top, toJSON() {} }) as DOMRect;
  let bottomBar: HTMLElement | null = null;

  beforeEach(() => {
    bottom = 0;
    HTMLDivElement.prototype.getBoundingClientRect = function () {
      return rect(bottom - 120, 120);
    };
    HTMLButtonElement.prototype.getBoundingClientRect = function () {
      return rect(bottom - 120, 56);
    };
    Object.defineProperty(window, "innerHeight", { configurable: true, value: 844 });
  });
  afterEach(() => {
    HTMLDivElement.prototype.getBoundingClientRect = realDiv;
    HTMLButtonElement.prototype.getBoundingClientRect = realButton;
    bottomBar?.remove();
    bottomBar = null;
  });

  /** The phone's bottom bar, 56px of the screen's foot. */
  const withBottomBar = () => {
    bottomBar = document.createElement("nav");
    bottomBar.className = "bnav";
    Object.defineProperty(bottomBar, "offsetHeight", { value: 56 });
    document.body.appendChild(bottomBar);
  };
  const tucked = () => buybar().getAttribute("data-hidden") === "true";
  const scrollTo = (at: number) =>
    act(() => {
      bottom = at;
      window.dispatchEvent(new Event("scroll"));
    });

  it("is tucked while Buy now is whole on screen", () => {
    bottom = 520;
    render(null);
    expect(tucked()).toBe(true);
    // Buy now ends exactly on the screen's foot: still whole.
    scrollTo(844 + 64);
    expect(tucked()).toBe(true);
  });

  it("is up while Buy now is below the screen, or cut by its foot", () => {
    // A first view with Buy now under the photo and the price.
    bottom = 1400;
    render(null);
    expect(tucked()).toBe(false);
    // One pixel of Buy now under the foot.
    scrollTo(844 + 64 + 1);
    expect(tucked()).toBe(false);
    scrollTo(700);
    expect(tucked()).toBe(true);
  });

  it("takes the top of the phone's bottom bar as the foot: a Buy now the bar cuts is not whole", () => {
    withBottomBar();
    // Buy now from 765 to 821; the bar starts at 788.
    bottom = 885;
    render(null);
    expect(tucked()).toBe(false);
    // Buy now ends at 788, on the bar's top.
    scrollTo(852);
    expect(tucked()).toBe(true);
  });

  it("comes up once Buy now has scrolled off the top, even in one jump from below, and goes when it is back", () => {
    bottom = 520;
    render(null);
    expect(tucked()).toBe(true);
    scrollTo(-2400);
    expect(tucked()).toBe(false);
    scrollTo(320);
    expect(tucked()).toBe(true);
  });

  it("while the bar is up the page's own Buy now stands down, so a slice of it never shows beside the bar", () => {
    withBottomBar();
    const own = () => host.querySelector<HTMLButtonElement>("[data-buy-now]")!;
    // Buy now from 778 to 834; the bottom bar starts at 788 and cuts it.
    bottom = 898;
    render(null);
    expect(tucked()).toBe(false);
    expect(own().getAttribute("data-stood-down")).toBe("true");
    // Scrolled whole into view: the bar goes and the page's button is back.
    scrollTo(852);
    expect(tucked()).toBe(true);
    expect(own().hasAttribute("data-stood-down")).toBe(false);
    // Past the top: the bar is up again, and the page's button stands down.
    scrollTo(-2400);
    expect(tucked()).toBe(false);
    expect(own().getAttribute("data-stood-down")).toBe("true");
  });

  it("with the offer form open the bar is tucked, and the page's own Buy now is drawn", () => {
    bottom = 1400;
    render(null);
    const own = () => host.querySelector<HTMLButtonElement>("[data-buy-now]")!;
    expect(own().getAttribute("data-stood-down")).toBe("true");
    const offer = [...buybar().querySelectorAll("button")].find((b) => b.textContent === "Offer");
    act(() => offer!.click());
    expect(tucked()).toBe(true);
    expect(own().hasAttribute("data-stood-down")).toBe(false);
  });

  it("Buy now is the large pill", () => {
    render(null);
    const buy = [...host.querySelectorAll("button")].find((b) => b.textContent === "Buy now");
    expect(buy?.className).toContain("btn--l");
  });
});
