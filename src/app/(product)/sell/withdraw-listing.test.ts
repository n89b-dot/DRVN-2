import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * N77 (OS-W33, Neil's ruling: withdraw, don't delete). A listing with offers
 * is withdrawn through withdraw_listing (20261107220700), never deleted; the
 * delete guard's refusal (LW409) turns the dialog into Withdraw.
 */
const state = vi.hoisted(() => ({
  rpc: vi.fn(),
  listing: null as Record<string, unknown> | null,
  releaseLapsed: vi.fn(),
  deleteError: null as { code: string; message: string } | null,
}));

vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw Object.assign(new Error(`redirect ${to}`), { digest: `NEXT_REDIRECT;${to}` });
  },
}));
vi.mock("@/lib/revalidate", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/analytics", () => ({ capture: vi.fn() }));
vi.mock("@/lib/monitoring", () => ({ reportError: vi.fn() }));
vi.mock("@/lib/payments/connect", () => ({ sellerCanPublish: async () => true }));
vi.mock("@/lib/media-lifecycle", () => ({ deleteMediaIfUnreferenced: vi.fn(), finalizeMediaUrls: vi.fn(), scheduleMediaCleanup: vi.fn() }));
vi.mock("@/lib/listing-import/consume", () => ({ consumeListingImport: vi.fn() }));
vi.mock("@/features/agent/actions", () => ({ saveListingAgentForRequest: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: "seller" } } }) },
    rpc: (...args: unknown[]) => Promise.resolve(state.rpc(...args)),
    from: () => {
      const query = {
        select: () => query,
        maybeSingle: async () => ({ data: state.listing, error: null }),
        delete: () => query,
        eq: () => query,
        then: (resolve: (value: unknown) => unknown) => Promise.resolve({ error: state.deleteError }).then(resolve),
      };
      return query;
    },
  }),
}));

vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({}) }));
vi.mock("@/lib/payments/reservation-expiry", () => ({ releaseLapsedHolds: state.releaseLapsed }));

import { deleteListing, setListingStatus, withdrawListing } from "./actions";

function form(id = "listing-1", status?: string) {
  const data = new FormData();
  data.set("id", id);
  if (status) data.set("status", status);
  return data;
}

beforeEach(() => {
  state.rpc.mockReset();
  state.deleteError = null;
  state.listing = null;
  state.releaseLapsed.mockReset();
});

describe("N77 withdraw, don't delete", () => {
  it("withdraws through the one database step and says the buyers were told", async () => {
    state.rpc.mockReturnValue({ data: { outcome: "withdrawn", offers_ended: 2 }, error: null });
    const result = await withdrawListing(null, form());
    expect(state.rpc).toHaveBeenCalledWith("withdraw_listing", { p_listing: "listing-1" });
    expect(result?.ok).toBe("Withdrawn. 2 open offers ended, and the buyers were told.");
  });

  it("leaves a reserved or sold listing to its order", async () => {
    state.rpc.mockReturnValue({ data: null, error: { code: "LW423", message: "x" } });
    expect((await withdrawListing(null, form()))?.error).toContain("mid-checkout or sold");
  });

  it("turns a delete of a listing with offers into a withdraw, never deleting it", async () => {
    state.deleteError = { code: "LW409", message: "This listing has offers." };
    const result = await deleteListing(null, form());
    expect(result).toMatchObject({ withdrawInstead: true });
    expect(result?.error).toContain("withdrawn instead of deleted");
  });

  // OS-W33 follow-up (20261108110100): Archive used to change the status
  // alone, leaving the buyers' offers live on a listing they could no longer
  // see. It is the same step as Withdraw now.
  it("archives through withdraw_listing, so live offers end and buyers are told", async () => {
    state.rpc.mockReturnValue({ data: { outcome: "withdrawn", offers_ended: 1 }, error: null });
    const result = await setListingStatus(null, form("listing-1", "archived"));
    expect(state.rpc).toHaveBeenCalledWith("withdraw_listing", { p_listing: "listing-1" });
    expect(result?.ok).toBe("Withdrawn. 1 open offer ended, and the buyer was told.");
  });

  it("leaves a listing moderation removed to moderation", async () => {
    state.rpc.mockReturnValue({ data: null, error: { code: "LW403", message: "x" } });
    expect((await withdrawListing(null, form()))?.error).toContain("removed by moderation");
  });
});

describe("a part a checkout held past its time is the seller's again", () => {
  const lapsed = { status: "reserved", reserved_until: "2020-01-01T00:00:00Z" };

  it("is given back before it is withdrawn", async () => {
    state.listing = lapsed;
    state.releaseLapsed.mockResolvedValue({ held: [] });
    state.rpc.mockReturnValue({ data: { outcome: "withdrawn", offers_ended: 0 }, error: null });
    expect((await withdrawListing(null, form()))?.ok).toBeTruthy();
    expect(state.releaseLapsed).toHaveBeenCalledWith(expect.anything(), { listingIds: ["listing-1"] });
    expect(state.releaseLapsed.mock.invocationCallOrder[0]).toBeLessThan(state.rpc.mock.invocationCallOrder[0]);
  });

  it("changes nothing while that buyer's payment is still settling", async () => {
    state.listing = lapsed;
    state.releaseLapsed.mockResolvedValue({ held: ["listing-1"] });
    for (const act of [withdrawListing, deleteListing]) {
      expect((await act(null, form()))?.error).toBe("We're still checking whether an earlier buyer paid for this. Try again in a few minutes.");
    }
    expect((await setListingStatus(null, form("listing-1", "paused")))?.error).toContain("still checking");
    expect(state.rpc).not.toHaveBeenCalled();
  });

  it("releases nothing from a checkout still running", async () => {
    state.listing = { status: "reserved", reserved_until: "2999-01-01T00:00:00Z" };
    state.rpc.mockReturnValue({ data: null, error: { code: "LW423", message: "x" } });
    expect((await withdrawListing(null, form()))?.error).toContain("mid-checkout or sold");
    expect(state.releaseLapsed).not.toHaveBeenCalled();
  });
});
