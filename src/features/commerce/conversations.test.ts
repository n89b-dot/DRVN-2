import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/monitoring", () => ({ reportError: vi.fn() }));

import {
  enquiriesByPerson,
  loadInbox,
  loadThread,
  markConversationRead,
  unreadShown,
  validThreadBefore,
  type EnquiryTopicRow,
} from "./conversations";

const ME = "buyer";
const SELLER = "seller";

function topic(over: Partial<EnquiryTopicRow> = {}): EnquiryTopicRow {
  return { other_id: SELLER, listing_id: "part-1", last_at: "2026-11-07T12:00:00Z", title: "Garrett turbo", seller_id: SELLER, status: "active", price_cents: 120000, ...over };
}

/**
 * Just enough of the Supabase client for the loaders: every chain resolves
 * to its table's rows (newest first, honouring limit), and each RPC to its
 * own rows.
 */
function fakeSupabase(rows: Record<string, unknown[]>, rpcs: Record<string, unknown[]>) {
  return {
    rpc: async (name: string) => ({ data: rpcs[name] ?? [], error: null }),
    from: (table: string) => {
      let limit = Infinity;
      const query: Record<string, unknown> = {};
      for (const method of ["select", "eq", "in", "or", "is", "not", "order", "lt"]) query[method] = () => query;
      query.limit = (n: number) => { limit = n; return query; };
      query.then = (resolve: (value: unknown) => void) => resolve({ data: (rows[table] ?? []).slice(0, limit), error: null });
      return query;
    },
  } as unknown as Parameters<typeof loadInbox>[0];
}

describe("R-directcontact: listing enquiries are deals in the inbox and the thread", () => {
  it("files each topic under the other person, once per listing, newest first", () => {
    const byPerson = enquiriesByPerson(
      [topic({ listing_id: "part-2", title: "Intake", last_at: "2026-11-07T11:00:00Z" }), topic({ last_at: "2026-11-07T13:00:00Z" }), topic()],
      ME,
      [SELLER],
    );
    expect(byPerson.get(SELLER)).toEqual([
      expect.objectContaining({ listing_id: "part-1", at: "2026-11-07T13:00:00Z", seller_id: SELLER }),
      expect.objectContaining({ listing_id: "part-2", title: "Intake" }),
    ]);
  });

  it("ignores a listing that belongs to neither of them, and people not on the page", () => {
    const byPerson = enquiriesByPerson([topic({ seller_id: "someone-else" }), topic({ other_id: "not-listed" })], ME, [SELLER]);
    expect(byPerson.get(SELLER)).toEqual([]);
    expect(byPerson.has("not-listed")).toBe(false);
  });

  it("shows an enquiry-only conversation's deal in the inbox row", async () => {
    const supabase = fakeSupabase(
      { messages: [{ id: "m1", sender_id: ME, kind: "message" }] },
      {
        list_conversations: [{ id: "c1", counterparty_id: SELLER, last_message_id: "m1", last_message_at: "2026-11-07T12:00:00Z", last_message_preview: "Does it fit?", unread_count: 0, total_count: 1 }],
        my_listing_enquiries: [topic()],
      },
    );
    const inbox = await loadInbox(supabase, ME, { filter: "buying", query: "", page: 1 });
    expect(inbox.rows[0].deals).toEqual([
      expect.objectContaining({ key: "listing:part-1", kind: "listing", side: "buying", label: "You asked about it" }),
    ]);
  });

  it("keeps an old listing as a topic after more than 500 newer messages about another", async () => {
    // 600 newer messages about part-2, then the first one about part-1.
    const newer = Array.from({ length: 600 }, (_, i) => ({
      id: `m${i}`, sender_id: i % 2 ? ME : SELLER, recipient_id: i % 2 ? SELLER : ME, body: "more", kind: "message", attachments: [],
      order_id: null, offer_id: null, listing_id: "part-2", read_at: null, created_at: new Date(Date.UTC(2026, 10, 7, 12, 0, 600 - i)).toISOString(),
    }));
    const oldest = { ...newer[0], id: "first", listing_id: "part-1", created_at: "2026-11-01T09:00:00Z" };
    const supabase = fakeSupabase(
      { messages: [...newer, oldest] },
      { my_listing_enquiries: [topic({ listing_id: "part-2", title: "Intake", last_at: newer[0].created_at }), topic({ last_at: oldest.created_at })] },
    );
    const thread = await loadThread(supabase, ME, { conversationId: "c1", otherId: SELLER, dealKey: null });
    expect(thread.deals.map((d) => d.key)).toEqual(["listing:part-2", "listing:part-1"]);
  });

  it("carries each offer's asking price, so a seller's counter in Messages has the same bounds as on Offers (round 9, 17)", async () => {
    const offerRow = {
      id: "o1", status: "open", buyer_id: SELLER, listing_id: "part-1", amount_cents: 80000, counter_amount_cents: null,
      created_at: "2026-11-07T12:00:00Z", countered_at: null, responded_at: null, updated_at: "2026-11-07T12:00:00Z",
      expires_at: "2026-11-09T12:00:00Z", round_count: 0, ended_reason: null,
      listings: { id: "part-1", title: "Garrett turbo", seller_id: ME, price_cents: 120000 },
    };
    const supabase = fakeSupabase({ messages: [], offers: [offerRow] }, {});
    const thread = await loadThread(supabase, ME, { conversationId: "c1", otherId: SELLER, dealKey: null });
    // The fake answers both offer reads with the row; each carries the price.
    expect(thread.offers.length).toBeGreaterThan(0);
    for (const offer of thread.offers) expect(offer).toMatchObject({ id: "o1", asking_cents: 120000 });
  });
});

describe("review finding 17: only messages read successfully are marked read", () => {
  /** A client that records every messages update and its filters. */
  function recordingSupabase(messages: { data: unknown[] | null; error: unknown }) {
    const updates: { values: unknown; filters: unknown[][] }[] = [];
    const reads: unknown[][] = [];
    const client = {
      rpc: async () => ({ data: [], error: null }),
      storage: { from: () => ({ createSignedUrls: async () => ({ data: [], error: null }) }) },
      from: (table: string) => {
        const filters: unknown[][] = [];
        const query: Record<string, unknown> = {};
        for (const method of ["select", "eq", "in", "or", "is", "not", "order", "lt", "limit"]) {
          query[method] = (...args: unknown[]) => {
            filters.push([method, ...args]);
            return query;
          };
        }
        query.update = (values: unknown) => {
          updates.push({ values, filters });
          return query;
        };
        query.then = (resolve: (value: unknown) => void) => {
          if (table === "messages" && !updates.some((u) => u.filters === filters)) {
            reads.push(filters);
            return resolve(messages);
          }
          return resolve({ data: [], error: null });
        };
        return query;
      },
    };
    return { client: client as unknown as Parameters<typeof loadThread>[0], updates, reads };
  }

  const row = (id: string, over: Record<string, unknown> = {}) => ({
    id, sender_id: SELLER, body: "hi", created_at: "2026-12-18T10:00:00.123456Z", kind: "message",
    attachments: [], order_id: null, offer_id: null, listing_id: null, read_at: null, ...over,
  });
  const target = { conversationId: "c1", otherId: SELLER, dealKey: null };

  it("accepts the thread's own history place, microseconds kept, and nothing else", () => {
    expect(validThreadBefore("2026-12-18T10:00:00.123456+00:00")).toBe(true);
    expect(validThreadBefore("2026-12-18T10:00:00Z")).toBe(true);
    for (const bad of ["yesterday", "2026-12-18", "2026-13-40T99:00:00Z", "2026-12-18T10:00:00Z'); drop", undefined, 42]) {
      expect(validThreadBefore(bad)).toBe(false);
    }
  });

  it("invalid history cursor performs no message read and no update", async () => {
    const { client, updates, reads } = recordingSupabase({ data: [row("m1")], error: null });
    const thread = await loadThread(client, ME, target, "not-a-time");
    expect(thread.messagesFailed).toBe(true);
    expect(reads).toEqual([]);
    await markConversationRead(client, ME, "c1", unreadShown(thread, ME));
    expect(updates).toEqual([]);
  });

  it("message read failure performs no receipt update", async () => {
    const { client, updates } = recordingSupabase({ data: null, error: { message: "down" } });
    const thread = await loadThread(client, ME, target);
    expect(thread.messagesFailed).toBe(true);
    expect(thread.messages).toEqual([]);
    await markConversationRead(client, ME, "c1", unreadShown(thread, ME));
    expect(updates).toEqual([]);
  });

  it("receipt update contains only unread IDs returned to this recipient", async () => {
    const { client, updates, reads } = recordingSupabase({
      data: [row("m3"), row("m2", { sender_id: ME }), row("m1", { read_at: "2026-12-18T09:00:00Z" }), row("m0")],
      error: null,
    });
    const thread = await loadThread(client, ME, target);
    // Newest first, ties broken by id, so a history page never skips or repeats.
    expect(reads[0]).toContainEqual(["order", "created_at", { ascending: false }]);
    expect(reads[0]).toContainEqual(["order", "id", { ascending: false }]);
    await markConversationRead(client, ME, "c1", unreadShown(thread, ME));
    expect(updates).toHaveLength(1);
    expect(updates[0].filters).toContainEqual(["in", "id", ["m0", "m3"]]);
    expect(updates[0].filters).toContainEqual(["eq", "recipient_id", ME]);
    expect(updates[0].filters).toContainEqual(["is", "read_at", null]);
  });

  it("a message arriving between read and update stays unread", async () => {
    const { client, updates } = recordingSupabase({ data: [row("m1")], error: null });
    const thread = await loadThread(client, ME, target);
    // m2 arrives now, after the read: the update names m1 alone, so the
    // database leaves m2 unread whatever the conversation holds.
    await markConversationRead(client, ME, "c1", unreadShown(thread, ME));
    expect(updates[0].filters).toContainEqual(["in", "id", ["m1"]]);
    expect(JSON.stringify(updates)).not.toContain("m2");
  });

  it("nothing shown unread, nothing updated", async () => {
    const { client, updates } = recordingSupabase({ data: [row("m1", { sender_id: ME })], error: null });
    const thread = await loadThread(client, ME, target);
    await markConversationRead(client, ME, "c1", unreadShown(thread, ME));
    expect(updates).toEqual([]);
  });
});
