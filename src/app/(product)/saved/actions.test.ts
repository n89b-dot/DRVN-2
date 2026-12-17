import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({ pages: [] as string[][], deleted: [] as string[][], rpcError: null as unknown, deleteError: null as unknown, filters: [] as [string, unknown][] }));

vi.mock("@/lib/revalidate", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/monitoring", () => ({ reportError: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: "me" } } }) },
    rpc: async () => (db.rpcError ? { data: null, error: db.rpcError } : { data: (db.pages.shift() ?? []).map((target_id) => ({ target_id })), error: null }),
    from: () => {
      const chain = {
        delete: () => chain,
        eq: (col: string, value: unknown) => {
          db.filters.push([col, value]);
          return chain;
        },
        in: async (_col: string, ids: string[]) => {
          if (db.deleteError) return { error: db.deleteError };
          db.deleted.push(ids);
          return { error: null };
        },
      };
      return chain;
    },
  }),
}));

import { clearUnavailableSaves } from "./actions";

beforeEach(() => {
  db.pages = [];
  db.deleted = [];
  db.filters = [];
  db.rpcError = null;
  db.deleteError = null;
});

describe("Clear them (7.2d)", () => {
  it("lets go of every unavailable save, a batch at a time, only the member's own", async () => {
    const full = Array.from({ length: 101 }, (_, i) => `a${i}`);
    db.pages = [full, ["b1", "b2"]];
    await expect(clearUnavailableSaves()).resolves.toEqual({ cleared: 103 });
    expect(db.deleted).toEqual([full, ["b1", "b2"]]);
    expect(db.filters).toContainEqual(["user_id", "me"]);
    expect(db.filters).toContainEqual(["target_type", "listing"]);
  });

  it("says so when the delete fails, and nothing is claimed cleared", async () => {
    db.pages = [["a1"]];
    db.deleteError = { message: "nope" };
    await expect(clearUnavailableSaves()).resolves.toEqual({ error: "We couldn't clear them. Try again.", cleared: 0 });
  });
});
