import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  rows: [] as { id: string; status: string; price_cents: number }[],
  error: null as { message: string } | null,
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/home/reads", () => ({ readWallPage: vi.fn() }));
vi.mock("@/lib/marketplace/query", () => ({
  viewerMarks: vi.fn(async () => ({ saved: [], liked: [] })),
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getClaims: async () => ({ data: { claims: { sub: "member-1" } } }) },
    from: () => {
      const builder = {
        select: () => builder,
        in: () => builder,
        limit: () => builder,
        then: (resolve: (value: unknown) => unknown) => resolve({ data: state.error ? null : state.rows, error: state.error }),
      };
      return builder;
    },
  }),
}));

const { wallMarks } = await import("./actions");

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

beforeEach(() => {
  state.rows = [];
  state.error = null;
});

describe("wallMarks: the kept parts as they are now", () => {
  it("says which are sold, reserved or no longer for sale, and their price now", async () => {
    state.rows = [
      { id: id(1), status: "active", price_cents: 9900 },
      { id: id(2), status: "sold", price_cents: 41000 },
      { id: id(3), status: "reserved", price_cents: 12000 },
      { id: id(4), status: "paused", price_cents: 5000 },
    ];
    const marks = await wallMarks([id(1), id(2), id(3), id(4), id(5)]);
    expect(marks.ok && marks.parts).toEqual([
      { id: id(1), status_flag: null, price_cents: 9900 },
      { id: id(2), status_flag: "sold", price_cents: 41000 },
      { id: id(3), status_flag: "reserved", price_cents: 12000 },
      { id: id(4), status_flag: "unavailable", price_cents: 5000 },
      // One the member can no longer read at all: taken down, or archived.
      { id: id(5), status_flag: "unavailable", price_cents: null },
    ]);
  });

  it("claims nothing about them when the read fails", async () => {
    state.error = { message: "timeout" };
    const marks = await wallMarks([id(1)]);
    expect(marks.ok && marks.parts).toBeNull();
  });
});
