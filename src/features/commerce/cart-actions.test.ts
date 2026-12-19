import { beforeEach, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ get: vi.fn(), set: vi.fn(), remove: vi.fn(), listing: vi.fn(), redirect: vi.fn(), release: vi.fn(), user: vi.fn(), guestOrders: vi.fn(), unpaid: vi.fn(), holds: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("@/lib/cart", () => ({ MAX_CART_ITEMS: 50, getCartIds: mocks.get, setCartIds: mocks.set, removeCartIds: mocks.remove }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth: { getUser: async () => ({ data: { user: mocks.user() } }) }, from: () => ({ select: () => ({ eq: () => ({ maybeSingle: mocks.listing }) }) }) }) }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({}) }));
vi.mock("@/lib/guest-checkout", () => ({ readGuestReceipts: mocks.guestOrders }));
vi.mock("./checkout-release", () => ({ releaseCheckoutHolding: mocks.release }));
vi.mock("@/lib/checkout-data", () => ({ loadOwnCheckoutHolds: mocks.holds }));
vi.mock("@/lib/payments/connect", () => ({ sellersNotTakingPayment: mocks.unpaid }));
import { addToCart, buyNow, removeFromCart } from "./cart-actions";
function form() { const data = new FormData(); data.set("listing_id", "part"); return data; }
beforeEach(() => { vi.clearAllMocks(); mocks.get.mockResolvedValue([]); mocks.set.mockResolvedValue(undefined); mocks.remove.mockResolvedValue(undefined); mocks.listing.mockResolvedValue({ data: { id: "part", status: "active", seller_id: "seller" } }); mocks.redirect.mockImplementation(() => { throw new Error("redirect"); }); mocks.release.mockResolvedValue({ outcome: "none" }); mocks.user.mockReturnValue({ id: "buyer" }); mocks.guestOrders.mockResolvedValue([]); mocks.unpaid.mockResolvedValue(new Set()); mocks.holds.mockResolvedValue(new Map()); });
it("does not add the same item twice", async () => { mocks.get.mockResolvedValue(["part"]); expect((await addToCart(form())).ok).toBeTruthy(); expect(mocks.set).not.toHaveBeenCalled(); });
it("does not claim success for an item beyond cart capacity", async () => { mocks.get.mockResolvedValue(Array.from({ length: 50 }, (_, i) => `part-${i}`)); expect((await addToCart(form())).error).toContain("full"); expect(mocks.set).not.toHaveBeenCalled(); });
it("announces cookie write failure", async () => { mocks.set.mockRejectedValue(new Error("cookie failure")); expect((await addToCart(form())).error).toContain("Couldn't save"); });
it("buy now shares availability validation", async () => { mocks.listing.mockResolvedValue({ data: { status: "sold" } }); expect((await buyNow(form())).error).toContain("no longer available"); expect(mocks.set).not.toHaveBeenCalled(); expect(mocks.redirect).not.toHaveBeenCalled(); });
it("buy now does not redirect after a failed cookie write", async () => { mocks.set.mockRejectedValue(new Error("cookie failure")); expect((await buyNow(form())).error).toBeTruthy(); expect(mocks.redirect).not.toHaveBeenCalled(); });
it("buy now redirects after a successful cart write", async () => { await expect(buyNow(form())).rejects.toThrow("redirect"); expect(mocks.set).toHaveBeenCalledWith(["part"]); expect(mocks.redirect).toHaveBeenCalledWith("/cart?buynow=1"); });
it("removal is retryable after cookie failure", async () => { mocks.remove.mockRejectedValueOnce(new Error("cookie failure")); expect((await removeFromCart(form())).error).toBeTruthy(); expect((await removeFromCart(form())).ok).toBeTruthy(); expect(mocks.remove).toHaveBeenCalledTimes(2); });

// OS-W17 ("Edit cart"): a held part has Let it go, which releases the
// buyer's own checkout so the changed basket can check out again at once.
it("Edit cart: removing a part the buyer's checkout holds releases that checkout, then drops the line", async () => {
  mocks.release.mockResolvedValue({ outcome: "released" });
  const result = await removeFromCart(form());
  expect(mocks.release).toHaveBeenCalledWith(expect.anything(), { listingId: "part", buyerId: "buyer" });
  expect(mocks.release.mock.invocationCallOrder[0]).toBeLessThan(mocks.remove.mock.invocationCallOrder[0]);
  expect(mocks.remove).toHaveBeenCalledWith(["part"]);
  expect(result.ok).toContain("Checkout cancelled.");
});
it("Edit cart: a guest's held part is released through this browser's signed receipt", async () => {
  mocks.user.mockReturnValue(null);
  mocks.guestOrders.mockResolvedValue([["order-guest"]]);
  mocks.release.mockResolvedValue({ outcome: "released" });
  await removeFromCart(form());
  expect(mocks.release).toHaveBeenCalledWith(expect.anything(), { listingId: "part", guestOrderIds: ["order-guest"] });
  expect(mocks.remove).toHaveBeenCalledWith(["part"]);
});
it("Edit cart: keeps the line (and the hold) when the checkout's payment can't be resolved", async () => {
  mocks.release.mockResolvedValue({ outcome: "unresolved" });
  const result = await removeFromCart(form());
  expect(result.error).toContain("still being confirmed");
  expect(mocks.remove).not.toHaveBeenCalled();
});
it("Edit cart: says the part is paid for instead of removing it when the checkout settled", async () => {
  mocks.release.mockResolvedValue({ outcome: "settled" });
  const result = await removeFromCart(form());
  expect(result.error).toContain("already been paid");
  expect(mocks.remove).not.toHaveBeenCalled();
});

// Walk-through issue 1: a part whose seller can't be paid yet isn't added to
// the cart, so nobody fills in a checkout for something they can't have.
it("add to cart refuses a part whose seller can't take payment yet, in the product's words", async () => {
  mocks.unpaid.mockResolvedValue(new Set(["seller"]));
  const result = await addToCart(form());
  expect(mocks.unpaid).toHaveBeenCalledWith(["seller"]);
  expect(result.error).toContain("can't be bought yet");
  expect(mocks.set).not.toHaveBeenCalled();
});
it("buy now refuses it too, without opening the cart", async () => {
  mocks.unpaid.mockResolvedValue(new Set(["seller"]));
  expect((await buyNow(form())).error).toContain("can't be bought yet");
  expect(mocks.redirect).not.toHaveBeenCalled();
});

// Walk-through issue 2: "Let it go" is the holder's alone. Who holds the
// part is checked on the server, by the account or this browser's own signed
// receipt; anyone else gets exactly the answer for a part never held, so it
// says nothing about whether the order exists.
it("walk-through issue 2: another visitor's Let it go releases nothing and reads like any removal", async () => {
  mocks.user.mockReturnValue(null);
  mocks.guestOrders.mockResolvedValue([]);
  const stranger = await removeFromCart(form());
  expect(mocks.release).toHaveBeenCalledWith(expect.anything(), { listingId: "part", guestOrderIds: [] });

  mocks.user.mockReturnValue({ id: "someone-else" });
  const member = await removeFromCart(form());
  expect(mocks.release).toHaveBeenLastCalledWith(expect.anything(), { listingId: "part", buyerId: "someone-else" });

  expect(stranger).toEqual({ ok: "Removed from cart." });
  expect(member).toEqual({ ok: "Removed from cart." });
});

it("walk-through issue 2: letting a checkout go says so plainly", async () => {
  mocks.release.mockResolvedValue({ outcome: "released" });
  expect((await removeFromCart(form())).ok).toBe("Checkout cancelled. The hold was released.");
});

const hold = (kind: "cart" | "offer") => new Map([["part", { kind, orderId: "o1", href: "/x", title: null, reservedUntil: null }]]);

it("review finding 12: removing an accepted offer's part from the cart releases nothing and keeps the offer", async () => {
  mocks.holds.mockResolvedValue(hold("offer"));
  const result = await removeFromCart(form());
  expect(mocks.holds).toHaveBeenCalledWith("buyer");
  expect(mocks.release).not.toHaveBeenCalled();
  expect(mocks.remove).toHaveBeenCalledWith(["part"]);
  expect(result.ok).toBe("Removed from your cart. Your accepted offer is still open.");
});

it("review finding 12: a cart checkout's hold is released whatever the form says (a forged cart_only)", async () => {
  mocks.holds.mockResolvedValue(hold("cart"));
  mocks.release.mockResolvedValue({ outcome: "released" });
  const data = form();
  data.set("cart_only", "1");
  const result = await removeFromCart(data);
  expect(mocks.release).toHaveBeenCalledWith({}, { listingId: "part", buyerId: "buyer" });
  expect(result.ok).toBe("Checkout cancelled. The hold was released.");
});

it("a part held past its time can be added to the cart; one still held can't", async () => {
  const part = { id: "part", seller_id: "seller", status: "reserved" };
  mocks.listing.mockResolvedValue({ data: { ...part, reserved_until: "2020-01-01T00:00:00Z" } });
  expect((await addToCart(form())).ok).toBeTruthy();
  mocks.listing.mockResolvedValue({ data: { ...part, reserved_until: "2999-01-01T00:00:00Z" } });
  expect((await addToCart(form())).error).toBeTruthy();
});
