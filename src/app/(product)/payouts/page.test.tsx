import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Review of the Tuner build: Payouts said cleared money was "on its way to
// Stripe" whatever its transfer's state (item 4), and lost the payout
// account block when the earnings couldn't be read (item 7).

const state = vi.hoisted(() => ({
  ledger: null as unknown,
  transfers: { data: [] as { order_id: string; status: string; attempts?: number }[] | null, error: null as unknown },
  refundedSales: 0,
}));

vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`redirect:${to}`);
  },
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/payouts",
  useSearchParams: () => new URLSearchParams(),
}));

function query(result: unknown) {
  const chain: Record<string, unknown> = {};
  for (const method of ["select", "eq", "in", "not", "order", "limit"]) chain[method] = () => chain;
  chain.maybeSingle = async () => result;
  chain.then = (resolve: (value: unknown) => unknown) => Promise.resolve(result).then(resolve);
  return chain;
}

vi.mock("@/lib/supabase/page-context", () => ({
  getPageClient: async () => ({
    from: (table: string) =>
      query(
        table === "profiles"
          ? { data: { payouts_enabled: true }, error: null }
          : table === "orders"
            ? { count: state.refundedSales, error: null }
            : { data: [], error: null },
      ),
  }),
  getViewer: async () => ({ id: "me" }),
}));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({ from: () => query(state.transfers) }),
}));
vi.mock("@/lib/payments/connect", () => ({
  getConnectAccountId: async () => "acct_1",
  getConnectStatus: async () => ({ restricted: false, detailsSubmitted: true, requirementsDue: false }),
}));
vi.mock("@/lib/payments/ledger", () => ({
  LEDGER_FETCH_CAP: 500,
  getSellerLedger: async () => (state.ledger ? { status: "ok", ledger: state.ledger } : { status: "unavailable" }),
}));
vi.mock("@/lib/payments/provider", () => ({ getPaymentProvider: () => ({ name: "stripe" }), paymentsAreLive: () => true }));
vi.mock("@/lib/payments/payout-hold", () => ({ payoutClearsRule: () => "Money clears two days after delivery.", payoutHoldPhrase: () => "two days" }));
vi.mock("@/lib/monitoring", () => ({ reportError: vi.fn() }));
vi.mock("./setup-button", () => ({ SetupButton: ({ label }: { label: string }) => <button type="button">{label}</button> }));

const { default: PayoutsPage } = await import("./page");

function line(orderId: string, over: Record<string, unknown> = {}) {
  return {
    orderId,
    title: `Part ${orderId}`,
    state: "available",
    payoutCents: 10000,
    deliveredAt: "2026-12-10T10:00:00Z",
    availableAt: "2026-12-12T10:00:00Z",
    refundedCents: 0,
    refundShareCents: 0,
    feeRefundShareCents: 0,
    carriedCents: 0,
    carrySettled: false,
    carriedInCents: 0,
    ...over,
  };
}

function ledger(lines: ReturnType<typeof line>[]) {
  return { lines, heldCents: 0, clearingCents: 0, availableCents: 10000 * lines.length, paidOutCents: 0, owedCents: 0, creditCents: 0, hold: {}, truncated: false };
}

async function render() {
  return renderToStaticMarkup(await PayoutsPage({ searchParams: Promise.resolve({}) }));
}

beforeEach(() => {
  state.ledger = ledger([line("o1")]);
  state.transfers = { data: [{ order_id: "o1", status: "ready" }], error: null };
  state.refundedSales = 0;
});

// Walk-through issue 6: a seller whose only sale was refunded was told
// "Once a buyer pays for one of your parts, it lands here", though one had.
describe("nothing to pay out after a refund (walk-through issue 6)", () => {
  it("says the refunded sales don't pay out, not that no one has paid", async () => {
    state.ledger = ledger([]);
    state.refundedSales = 1;
    const html = await render();
    expect(html).not.toContain("Once a buyer pays for one of your parts");
    expect(html).toContain("A refunded sale doesn&#x27;t pay out, so it isn&#x27;t listed here.");
    expect(html).toContain('href="/orders?view=sales&amp;status=refunded"');
  });

  it("a seller with no sales at all is still told how a payout starts", async () => {
    state.ledger = ledger([]);
    const html = await render();
    expect(html).toContain("Once a buyer pays for one of your parts");
  });
});

describe("cleared money says where its transfer stands (item 4)", () => {
  it("on its way to Stripe only while its transfer is waiting or being sent", async () => {
    const html = await render();
    expect(html).toContain("on its way to Stripe");
    expect(html).not.toContain("held up");
  });

  it("a transfer that failed for good or needs DRVN is held up, and DRVN is looking into it", async () => {
    for (const status of ["failed", "blocked_unpayable"]) {
      state.transfers = { data: [{ order_id: "o1", status, attempts: 8 }], error: null };
      const html = await render();
      expect(html).toContain("the transfer to Stripe is held up. DRVN is looking into it.");
      expect(html).toContain("Held up");
      expect(html).not.toContain("on its way to Stripe");
    }
  });

  it("a transfer that failed and will be tried again says so, and not that DRVN is looking into it (Round 9)", async () => {
    state.transfers = { data: [{ order_id: "o1", status: "failed", attempts: 2 }], error: null };
    const html = await render();
    expect(html).toContain("the transfer to Stripe didn&#x27;t go through. It will be tried again.");
    expect(html).toContain("its transfer to Stripe will be tried again");
    expect(html).not.toContain("looking into it");
    expect(html).not.toContain("on its way to Stripe");
  });

  it("a failed read claims nothing", async () => {
    state.transfers = { data: null, error: { message: "timeout" } };
    const html = await render();
    expect(html).toContain("<strong>Cleared.</strong>");
    expect(html).not.toContain("on its way to Stripe");
    expect(html).not.toContain("held up");
  });

  it("one stuck among several is said, not hidden by the others", async () => {
    state.ledger = ledger([line("o1"), line("o2")]);
    state.transfers = { data: [{ order_id: "o1", status: "ready" }, { order_id: "o2", status: "failed", attempts: 8 }], error: null };
    const html = await render();
    expect(html).toContain("the transfer to Stripe is held up");
  });
});

describe("the payout account is its own read (item 7)", () => {
  it("keeps the account block and Update payout details when the earnings can't be read", async () => {
    state.ledger = null;
    const html = await render();
    expect(html).toContain("We couldn&#x27;t load your earnings just now");
    expect(html).toContain("Payout account");
    expect(html).toContain("Update payout details");
  });
});
