import { beforeEach, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  searches: [] as Array<Record<string, unknown>>, searchError: null as { code: string } | null,
  matches: { data: [{ title: "Matched part" }], count: 7, error: null as { code: string } | null },
  deliver: vi.fn(), update: vi.fn(), listingQuery: vi.fn(), window: [] as unknown[][],
  rpc: vi.fn(),
}));
vi.mock("@/lib/tracked-worker", () => ({ trackedWorker: (_name: string, _request: Request, run: () => Promise<Response>) => run() }));
vi.mock("@/lib/monitoring", () => ({ reportError: vi.fn(), flushMonitoring: vi.fn() }));
vi.mock("@/lib/notifications/deliver", () => ({ deliverNotification: state.deliver }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({ rpc: state.rpc, from: () => ({
  select: () => ({ eq: () => ({ order: () => ({ limit: async () => ({ data: state.searches, error: state.searchError }) }) }) }),
  update: (value: unknown) => { state.update(value); return { eq: async () => ({ error: null }) }; },
}) }) }));
vi.mock("@/lib/marketplace/query", () => ({ listingRowsQuery: (...args: unknown[]) => {
  state.listingQuery(...args);
  const query = {
    gt: (...a: unknown[]) => { state.window.push(["gt", ...a]); return query; },
    lte: (...a: unknown[]) => { state.window.push(["lte", ...a]); return query; },
    neq: () => query,
    order: (...a: unknown[]) => { state.window.push(["order", ...a]); return query; },
    limit: async () => state.matches,
  };
  return query;
} }));
import { POST } from "./route";
const request = () => new Request("http://localhost/api/jobs/saved-searches", { method: "POST", headers: { authorization: "Bearer test-worker-only" } });
beforeEach(() => {
  process.env.CRON_SECRET = "test-worker-only";
  state.searchError = null;
  state.searches = [{ id: "search", user_id: "owner", name: "My part", last_checked_at: "2026-01-01T00:00:00Z", params: { _version: "2", category: "interior", vehicle: "1-2", vyear: "2018", sort: "price_asc", min: "10", max: "200", ymin: "2010", ymax: "2020" } }];
  state.matches = { data: [{ title: "Matched part" }], count: 7, error: null };
  state.window = [];
  state.update.mockClear(); state.listingQuery.mockClear(); state.deliver.mockReset().mockResolvedValue("delivered");
  state.rpc.mockReset().mockResolvedValue({ data: { parts: 0, notified: 0, more: false }, error: null });
});
it("uses the complete saved definition and links to the same normalized search", async () => {
  const response = await POST(request());
  expect(response.status).toBe(200);
  expect(state.listingQuery.mock.calls[0].slice(1)).toEqual([{ category: "interior-lighting", vehicle: "1-2", vyear: "2018", sort: "price_asc", min: "10", max: "200", ymin: "2010", ymax: "2020" }, "owner"]);
  const notification = state.deliver.mock.calls[0][0];
  expect(notification.title).toBe("7 new parts match My part");
  const link = new URL(notification.href, "http://localhost");
  expect(link.pathname).toBe("/marketplace/interior-lighting");
  expect(link.searchParams.get("vehicle")).toBe("1-2");
  expect(link.searchParams.get("vyear")).toBe("2018");
  expect(link.searchParams.get("sort")).toBe("price_asc");
  expect(state.update).toHaveBeenCalledOnce();
});
it("does not lose matches after a failed delivery", async () => {
  state.deliver.mockResolvedValue("failed");
  expect((await POST(request())).status).toBe(503);
  expect(state.update).not.toHaveBeenCalled();
});
it("a query failure is unhealthy and does not advance the cursor", async () => {
  state.matches.error = { code: "PGRST202" };
  expect((await POST(request())).status).toBe(503);
  expect(state.deliver).not.toHaveBeenCalled(); expect(state.update).not.toHaveBeenCalled();
});
it("first opt-in establishes a baseline without notifying about old inventory", async () => {
  state.searches[0].last_checked_at = null;
  expect((await POST(request())).status).toBe(200);
  expect(state.listingQuery).not.toHaveBeenCalled(); expect(state.deliver).not.toHaveBeenCalled();
  expect(state.update).toHaveBeenCalledOnce();
});
it("unsupported versions cannot silently widen an alert", async () => {
  state.searches[0].params = { _version: "999", q: "specific part" };
  expect((await POST(request())).status).toBe(503);
  expect(state.listingQuery).not.toHaveBeenCalled(); expect(state.deliver).not.toHaveBeenCalled();
  expect(state.update).not.toHaveBeenCalled();
});
it("a failed search inventory lookup fails visibly", async () => {
  state.searchError = { code: "42501" };
  expect((await POST(request())).status).toBe(500);
  expect(state.update).not.toHaveBeenCalled();
});
it("a part published from a draft enters the window when it is published, not when it was saved (N73)", async () => {
  expect((await POST(request())).status).toBe(200);
  const [gt, lte, order] = state.window;
  expect(gt).toEqual(["gt", "published_at", "2026-01-01T00:00:00Z"]);
  expect(lte?.[0]).toBe("lte");
  expect(lte?.[1]).toBe("published_at");
  expect(order).toEqual(["order", "published_at", { ascending: false }]);
  expect(state.window.some((call) => call[1] === "created_at")).toBe(false);
});

// The followed-seller pass (PRD 2026-12 B-2). Who is told, the one notice per
// seller and the marker are the database's: supabase/tests/followed_seller_notice_guard.sql.
it("sends the followed-seller notices in the same run, as one database call", async () => {
  state.rpc.mockResolvedValue({ data: { parts: 5, notified: 3, more: true }, error: null });
  const response = await POST(request());
  expect(response.status).toBe(200);
  expect(state.rpc.mock.calls).toEqual([["deliver_followed_seller_notices"]]);
  const body = await response.json();
  expect(body.followedSellers).toEqual({ parts: 5, notified: 3, more: true });
  // The saved-search pass is reported as before, beside it.
  expect(body).toMatchObject({ checked: 1, matchedSearches: 1, notified: 1, failed: 0 });
});
it("never writes a followed-seller notice itself: one per part would be one per call", async () => {
  await POST(request());
  expect(state.deliver.mock.calls.map(([notice]) => notice.kind)).toEqual(["saved_search"]);
});
it("a failed followed-seller pass is unhealthy and does not stop the saved-search pass", async () => {
  state.rpc.mockResolvedValue({ data: null, error: { code: "57014" } });
  const response = await POST(request());
  expect(response.status).toBe(503);
  expect((await response.json()).followedSellers).toEqual({ error: true });
  expect(state.deliver).toHaveBeenCalledOnce(); expect(state.update).toHaveBeenCalledOnce();
});
it("a followed-seller call that throws is unhealthy, not a crash", async () => {
  state.rpc.mockRejectedValue(new Error("fetch failed"));
  const response = await POST(request());
  expect(response.status).toBe(503);
  expect(state.update).toHaveBeenCalledOnce();
});
it("a failed saved-search pass does not stop the followed-seller pass", async () => {
  state.searchError = { code: "42501" };
  state.rpc.mockResolvedValue({ data: { parts: 2, notified: 1, more: false }, error: null });
  const response = await POST(request());
  expect(response.status).toBe(500);
  expect(state.rpc).toHaveBeenCalledOnce();
  expect((await response.json()).followedSellers).toEqual({ parts: 2, notified: 1, more: false });
});
it("an answer that is not the expected shape counts nothing and is not trusted as more", async () => {
  state.rpc.mockResolvedValue({ data: "ok", error: null });
  const response = await POST(request());
  expect(response.status).toBe(200);
  expect((await response.json()).followedSellers).toEqual({ parts: 0, notified: 0, more: false });
});
it("a wrong job secret reaches neither pass", async () => {
  const response = await POST(new Request("http://localhost/api/jobs/saved-searches", { method: "POST", headers: { authorization: "Bearer wrong" } }));
  expect(response.status).toBe(404);
  expect(state.rpc).not.toHaveBeenCalled(); expect(state.listingQuery).not.toHaveBeenCalled();
});
