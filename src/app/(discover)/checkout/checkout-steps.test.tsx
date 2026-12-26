// @vitest-environment jsdom
import { act, type ComponentProps, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

/**
 * Second review, findings 5, 7 and 8: what the checkout form offers once the
 * basket, or the payment, is no longer what the page was drawn for.
 */

const mocks = vi.hoisted(() => ({ quote: vi.fn(), pay: vi.fn(), again: vi.fn(), replace: vi.fn() }));

vi.mock("@/features/commerce/actions", () => ({ checkoutCart: mocks.pay, startGuestCheckoutAgain: mocks.again }));
vi.mock("@/features/commerce/shipping-quote-actions", () => ({ quoteCartShipping: mocks.quote }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: mocks.replace }), unstable_rethrow: () => {} }));
vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: ReactNode }) => <a href={href}>{children}</a>,
}));
vi.mock("motion/react", async (original) => ({
  ...(await original<typeof import("motion/react")>()),
  AnimatePresence: ({ children }: { children: ReactNode }) => <>{children}</>,
}));
vi.mock("../cart/payment-confirm", () => ({
  PaymentConfirm: ({ orderIds }: { orderIds: string[] }) => <div data-testid="card-form">{orderIds.join()}</div>,
}));

const { CheckoutSteps } = await import("./checkout-steps");
const { CheckoutLines, CheckoutPartCount, CheckoutTotalRows, CheckoutTotalsProvider } = await import("./checkout-totals-context");

const ORDER_A = "11111111-1111-4111-8111-111111111111";
const ORDER_B = "22222222-2222-4222-8222-222222222222";
const RATED = { id: "rated", title: "Turbo manifold", cents: 14000, drvn: true };
const RATED_TOO = { id: "rated-too", title: "Downpipe", cents: 9000, drvn: true };
const FLAT = { id: "flat", title: "Coolant cap", cents: 2000, drvn: false };
type Part = typeof RATED;

const basketOf = (parts: Part[]) => ({
  lines: parts.map((part) => ({
    id: part.id, title: part.title, priceCents: part.cents, shippingCents: 0, sellerId: part.id, sellerName: "", coverUrl: null, allowsCollection: false,
  })),
  unavailable: [],
  goodsCents: parts.reduce((sum, part) => sum + part.cents, 0),
  shippingCents: parts.includes(FLAT) ? 800 : 0,
  totalCents: 0,
  feeCents: 0,
  sellerCount: parts.length,
  allowsCollection: false,
  mixedFulfilment: false,
  drvnLines: parts.filter((part) => part.drvn).map(({ id, title }) => ({ id, title })),
});
const groupFor = (part: Part) => ({
  listingId: part.id, title: part.title, options: [{ quoteId: `quote-${part.id}`, serviceLabel: "UPS Ground", amountCents: 1500, estDeliveryDays: 4 }],
});

let root: Root;
let host: HTMLDivElement;

function page(parts: Part[], props: Partial<ComponentProps<typeof CheckoutSteps>> = {}) {
  const cart = basketOf(parts);
  act(() =>
    root.render(
      <CheckoutTotalsProvider cart={cart} orderIds={props.orderIds}>
        <aside>
          <CheckoutPartCount /> <CheckoutLines /> <CheckoutTotalRows />
        </aside>
        {form(parts, props)}
      </CheckoutTotalsProvider>
    )
  );
}

function form(parts: Part[], props: Partial<ComponentProps<typeof CheckoutSteps>> = {}) {
  const cart = basketOf(parts);
  return (
    <CheckoutSteps
      idempotencyKey="key"
      allowsCollection={false}
      bindBasket
      items={cart.lines.map((line) => ({ id: line.id, title: line.title, priceLabel: "" }))}
      total=""
      totalsBase={{ goodsCents: cart.goodsCents, flatShippingCents: cart.shippingCents }}
      drvnListings={cart.drvnLines}
      savedCards={[]}
      {...props}
    />
  );
}

const button = () => host.querySelector<HTMLButtonElement>("form button[type=submit]");
const submitted = (mock: typeof mocks.pay) => (mock.mock.calls.at(-1)![1] as FormData).getAll("basket_id");
const aside = () => host.querySelector("aside")!.textContent;

async function submit(fields: Record<string, string> = {}) {
  const values = {
    ship_name: "Buyer", ship_line1: "1 Main St", ship_city: "Austin", ship_postcode: "78701", ship_state: "TX", ...fields,
  };
  for (const [name, value] of Object.entries(values)) {
    const field = host.querySelector<HTMLInputElement>(`input[name="${name}"]:not([type=hidden])`);
    if (field) field.value = value;
  }
  await act(async () => host.querySelector("form")!.requestSubmit());
}

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.clearAllMocks();
  mocks.pay.mockResolvedValue({});
  mocks.again.mockResolvedValue({});
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

it("second review finding 7: losing the last rated seller leaves the flat-rate part payable", async () => {
  mocks.quote.mockResolvedValue({ groups: [], basket: basketOf([FLAT]) });
  act(() => root.render(form([RATED, FLAT])));
  expect(button()?.textContent).toBe("Get shipping rates");

  await submit();

  expect(submitted(mocks.quote)).toEqual(["rated", "flat"]);
  expect(host.textContent).toContain("No longer in this checkout: Turbo manifold. Check the total, then continue.");
  expect(button()?.textContent).toBe("Continue to payment");
  // Nothing is paid for without another press.
  expect(mocks.pay).not.toHaveBeenCalled();

  await submit();
  expect(mocks.quote).toHaveBeenCalledTimes(1);
  expect(submitted(mocks.pay)).toEqual(["flat"]);
});

it("second review finding 7: every summary drops the part with the form", async () => {
  mocks.quote.mockResolvedValue({ groups: [], basket: basketOf([FLAT]) });
  page([RATED, FLAT]);
  expect(aside()).toContain("2 parts");

  await submit();

  expect(aside()).toContain("1 part ");
  expect(aside()).not.toContain("Turbo manifold");
  expect(aside()).toContain("Parts$20");
  expect(aside()).toContain("Shipping$8");
});

it("second review finding 7: with one rated seller left, its rates are offered and the total is the new one", async () => {
  mocks.quote.mockResolvedValue({ groups: [groupFor(RATED_TOO)], basket: basketOf([RATED_TOO, FLAT]) });
  page([RATED, RATED_TOO, FLAT]);

  await submit();

  expect(host.querySelectorAll("input[type=radio]")).toHaveLength(1);
  expect(button()?.textContent).toBe("Continue to payment — $133");
  await submit();
  expect(submitted(mocks.pay)).toEqual(["rated-too", "flat"]);
  expect((mocks.pay.mock.calls[0][1] as FormData).get("quote_rated-too")).toBe("quote-rated-too");
});

it("second review finding 7: with nothing left there is nothing to press but the way back", async () => {
  mocks.quote.mockResolvedValue({ groups: [], basket: basketOf([]) });
  act(() => root.render(form([RATED])));

  await submit();

  expect(host.textContent).toContain("Nothing is left to buy here, and nothing was charged.");
  expect(button()).toBeNull();
  expect([...host.querySelectorAll("a")].map((link) => [link.textContent, link.getAttribute("href")])).toContainEqual(["Back to cart", "/cart"]);
});

it("second review finding 7: rates for one address are asked for again when the address changes", async () => {
  mocks.quote.mockResolvedValue({ groups: [groupFor(RATED)], basket: basketOf([RATED]) });
  act(() => root.render(form([RATED])));
  await submit();
  await submit({ ship_postcode: "48201" });
  expect(mocks.quote).toHaveBeenCalledTimes(2);
  expect(mocks.pay).not.toHaveBeenCalled();
  await submit({ ship_postcode: "48201" });
  expect(mocks.pay).toHaveBeenCalledTimes(1);
});

const paymentFor = (order: string, part: Part) => ({
  payment: {
    clientSecret: "secret", amountCents: part.cents, orderIds: [order],
    breakdown: { goodsCents: part.cents, shippingCents: 0, lines: [{ id: part.id, title: part.title, priceCents: part.cents }] },
  },
});

it("second review finding 5: no card form is offered on a page that has moved on to another basket", async () => {
  mocks.pay.mockResolvedValue(paymentFor(ORDER_A, FLAT));
  act(() => root.render(form([FLAT])));
  await submit();
  act(() => root.render(form([RATED])));
  expect(host.querySelector('[data-testid="card-form"]')).toBeNull();
  expect(mocks.replace).toHaveBeenCalledWith(`/checkout?order=${ORDER_A}`, { scroll: false });
});

it("second review finding 5: payment for A is never drawn beside B, and goes to A's own checkout", async () => {
  mocks.pay.mockResolvedValue(paymentFor(ORDER_A, FLAT));
  page([FLAT]);
  await submit();
  // The page has been redrawn for a part another tab added.
  page([RATED]);

  expect(host.querySelector('[data-testid="card-form"]')).toBeNull();
  expect(mocks.replace).toHaveBeenCalledWith(`/checkout?order=${ORDER_A}`, { scroll: false });
  expect(button()?.disabled).toBe(true);
  expect(aside()).toContain("Coolant cap");
  expect(aside()).not.toContain("Turbo manifold");

  // A's own page: the payment, and A everywhere.
  page([FLAT], { orderIds: [ORDER_A], orderId: ORDER_A, linked: true });
  expect(host.querySelector('[data-testid="card-form"]')?.textContent).toBe(ORDER_A);
  expect(aside()).toContain("Coolant cap");
});

it("second review finding 5: a checkout's own address never shows another checkout's payment", async () => {
  mocks.pay.mockResolvedValue(paymentFor(ORDER_A, FLAT));
  page([RATED], { orderIds: [ORDER_B], orderId: ORDER_B, linked: true });
  await submit();
  await submit();
  expect(host.querySelector('[data-testid="card-form"]')).toBeNull();
  expect(aside()).toContain("Turbo manifold");
});

const PICKUP = {
  shipping: { name: "Collection", line1: "", line2: null, city: "", postcode: "", country: "", state: null, phone: null, isCollection: true },
  quoteIds: {},
};

it("second review finding 8: a guest's held pickup is shown as a pickup and sent as one, with Start again to change it", async () => {
  page([FLAT], { needsEmail: true, resume: PICKUP, guestOrderId: ORDER_A, orderIds: [ORDER_A], linked: true, allowsCollection: true });

  expect(host.textContent).toContain("Collecting in person");
  expect(host.querySelector('input[name="ship_line1"]:not([type=hidden])')).toBeNull();

  const email = host.querySelector<HTMLInputElement>('input[name="email"]')!;
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(email, "guest@example.com");
    email.dispatchEvent(new Event("input", { bubbles: true }));
  });
  act(() => host.querySelector<HTMLInputElement>("#checkout-age")!.click());
  await submit();

  const sent = mocks.pay.mock.calls[0][1] as FormData;
  expect(sent.get("is_collection")).toBe("on");
  expect(sent.get("guest_order")).toBe(ORDER_A);
  expect(sent.get("ship_name")).toBe("Collection");

  const again = [...host.querySelectorAll("button")].find((el) => el.textContent === "Start again")!;
  await act(async () => again.click());
  expect(mocks.again).toHaveBeenCalledWith(ORDER_A);
});

const labels = () => [...host.querySelectorAll("form label.field__label")].map((label) => label.textContent);

it("one address form: checkout asks for a US address, in a US address's order", () => {
  act(() => root.render(form([FLAT])));
  expect(labels()).toEqual(["Full name", "Address line 1", "Address line 2 optional", "City", "State", "ZIP code", "Country", "Phone optional"]);
  expect(host.querySelector<HTMLInputElement>('input[name="ship_state"]')!.required).toBe(true);
  expect(host.querySelector<HTMLInputElement>('input[name="ship_postcode"]')!.getAttribute("autocomplete")).toBe("postal-code");
});

it("one address form: the country chosen is the one both submits send, and the one still shown after the rates come back", async () => {
  mocks.quote.mockResolvedValue({ groups: [groupFor(RATED)], basket: basketOf([RATED]) });
  act(() => root.render(form([RATED])));
  const country = () => host.querySelector<HTMLSelectElement>("#checkout-ship-country")!;
  act(() => {
    country().value = "GB";
    country().dispatchEvent(new Event("change", { bubbles: true }));
  });
  // Outside the United States, Canada and Australia a state is not asked for.
  expect(host.querySelector<HTMLInputElement>('input[name="ship_state"]')!.required).toBe(false);

  await submit({ ship_postcode: "M1 3HE", ship_state: "" });
  expect((mocks.quote.mock.calls[0][1] as FormData).get("ship_country")).toBe("GB");
  // React reset the form after the rates submit: the select still says so.
  expect(country().value).toBe("GB");

  await submit({ ship_postcode: "M1 3HE", ship_state: "" });
  expect((mocks.pay.mock.calls[0][1] as FormData).get("ship_country")).toBe("GB");
});
