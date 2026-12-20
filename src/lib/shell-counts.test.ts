import type { SupabaseClient } from "@supabase/supabase-js";
import { expect, it, vi } from "vitest";

import type { Database } from "@/lib/database.types";

import {
  loadOffersNeedingAttention,
  loadUnreadMessages,
  loadUnreadNotificationCount,
  readOfferAttentionByRole,
  readOffersNeedingAttention,
  readUnreadMessages,
} from "./shell-counts";

vi.mock("@/lib/monitoring", () => ({ reportError: vi.fn() }));
vi.mock("@/lib/agent/beta", () => ({ agentTabOpen: vi.fn() }));
vi.mock("@/lib/cart", () => ({ cartCount: vi.fn() }));

function client(prefs: unknown, unread: number) {
  const calls: { table: string; select?: [string, unknown]; or?: string; head?: boolean }[] = [];
  const from = vi.fn((table: string) => {
    const call: (typeof calls)[number] = { table };
    calls.push(call);
    const query: Record<string, unknown> = {};
    query.select = (columns: string, options?: { head?: boolean }) => {
      call.select = [columns, options];
      call.head = Boolean(options?.head);
      return query;
    };
    for (const method of ["eq", "is"]) query[method] = () => query;
    query.or = (filter: string) => {
      call.or = filter;
      return query;
    };
    query.maybeSingle = () => Promise.resolve({ data: { notification_prefs: prefs } });
    query.then = (resolve: (v: unknown) => unknown) => Promise.resolve({ count: unread, error: null }).then(resolve);
    return query;
  });
  // N62: the member's own settings come from my_notification_prefs, not the column.
  const rpc = vi.fn((name: string) => {
    expect(name).toBe("my_notification_prefs");
    return Promise.resolve({ data: prefs, error: null });
  });
  return { supabase: { from, rpc } as unknown as SupabaseClient<Database>, calls };
}

it("N30: counts every unread notification in the database, past 1,000", async () => {
  const { supabase, calls } = client({}, 1834);
  expect(await loadUnreadNotificationCount(supabase, "member")).toBe(1834);
  const read = calls.find((c) => c.table === "notifications")!;
  // An exact count of no rows — not up to 1,000 kinds counted here.
  expect(read.select).toEqual(["id", { count: "exact", head: true }]);
  expect(read.or).toBeUndefined();
  // The closed column is never asked for (N62).
  expect(calls.some((c) => c.table === "profiles")).toBe(false);
});

it("leaves muted kinds out in the query itself", async () => {
  const { supabase, calls } = client({ reviews: false }, 7);
  expect(await loadUnreadNotificationCount(supabase, "member")).toBe(7);
  expect(calls.find((c) => c.table === "notifications")!.or).toContain("kind.not.in.(review)");
});

function unreadsClient(result: { count: number | null; error: { message: string } | null }) {
  const query: Record<string, unknown> = {};
  for (const method of ["select", "eq", "gt"]) query[method] = () => query;
  query.then = (resolve: (v: unknown) => unknown) => Promise.resolve(result).then(resolve);
  return { from: () => query } as unknown as SupabaseClient<Database>;
}

it("6.4c: who's waiting is null when it can't be read, so Messages never says 'Nothing waiting'", async () => {
  const failed = unreadsClient({ count: null, error: { message: "down" } });
  expect(await readUnreadMessages(failed, "me")).toBeNull();
  // The rail's badge just leaves the number out.
  expect(await loadUnreadMessages(failed, "me")).toBe(0);
  expect(await readUnreadMessages(unreadsClient({ count: 3, error: null }), "me")).toBe(3);
  expect(await readUnreadMessages(unreadsClient({ count: 0, error: null }), "me")).toBe(0);
});

/** Two offer counts: the seller's open offers, then the member's countered ones. */
function offersClient(received: { count: number | null; error: unknown }, made: { count: number | null; error: unknown }, filters: unknown[][] = []) {
  const answers = [received, made];
  const from = vi.fn(() => {
    const answer = answers.shift()!;
    const query: Record<string, unknown> = {};
    const mine: unknown[] = [];
    filters.push(mine);
    for (const method of ["select", "eq", "or"]) query[method] = (...args: unknown[]) => {
      mine.push([method, ...args]);
      return query;
    };
    query.then = (resolve: (v: unknown) => unknown) => Promise.resolve(answer).then(resolve);
    return query;
  });
  return { from } as unknown as SupabaseClient<Database>;
}

it("offers needing attention: a failed read is null for a page that says it in words, 0 for a badge (Tuner 6.3a)", async () => {
  const ok = { count: 2, error: null };
  const failed = { count: null, error: { message: "down" } };
  expect(await readOffersNeedingAttention(offersClient(ok, { count: 1, error: null }), "member")).toBe(3);
  expect(await readOffersNeedingAttention(offersClient(failed, ok), "member")).toBeNull();
  expect(await readOffersNeedingAttention(offersClient(ok, failed), "member")).toBeNull();
  expect(await loadOffersNeedingAttention(offersClient(failed, ok), "member")).toBe(0);
});

it("second review finding 21: each side is counted on its own, and only the side that failed is unknown", async () => {
  const ok = { count: 2, error: null };
  const failed = { count: null, error: { message: "down" } };
  expect(await readOfferAttentionByRole(offersClient(ok, { count: 1, error: null }), "member")).toEqual({ received: 2, made: 1 });
  expect(await readOfferAttentionByRole(offersClient(failed, ok), "member")).toEqual({ received: null, made: 2 });
  expect(await readOfferAttentionByRole(offersClient(ok, failed), "member")).toEqual({ received: 2, made: null });
});

it("expired offers create no attention badge: both counts take only offers with no expiry or one still ahead (review finding 16)", async () => {
  const filters: unknown[][] = [];
  await readOffersNeedingAttention(offersClient({ count: 0, error: null }, { count: 0, error: null }, filters), "member");
  expect(filters).toHaveLength(2);
  for (const query of filters) {
    const live = (query as unknown[][]).find((call) => call[0] === "or");
    expect(live?.[1]).toMatch(/^expires_at\.is\.null,expires_at\.gt\.\d{4}-\d{2}-\d{2}T/);
  }
});
