import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  signedIn: true,
  read: vi.fn(),
  now: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/monitoring", () => ({ reportError: vi.fn() }));
vi.mock("@/lib/home/reads", () => ({ readWallPage: vi.fn(), readKeptCards: state.read, readWallNow: state.now }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getClaims: async () => ({ data: state.signedIn ? { claims: { sub: "member-1" } } : null }) },
  }),
}));

const { keptCards } = await import("./actions");

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const WALL = "b".repeat(64);
const card = (n: number) => ({ id: id(n), title: "Part", price_cents: 100, condition: "used", location: null, cover_url: null });

beforeEach(() => {
  state.signedIn = true;
  state.read.mockReset();
  state.now.mockReset();
  state.now.mockResolvedValue({ cars: [], followed: [], state: { whose: "all", cat: null, sub: null }, identity: WALL });
});

describe("keptCards: the kept parts as they are now, for their wall (night review, 7)", () => {
  it("reads each part again for the member's own wall, a hundred at a time", async () => {
    state.read.mockImplementation(async (_c: unknown, _v: string, _w: unknown, ids: string[]) => ({ cards: ids.slice(0, 1).map((x) => ({ ...card(0), id: x })), gone: ids.slice(1) }));
    const ids = Array.from({ length: 150 }, (_, i) => id(i));
    const kept = await keptCards({ whose: "car:m3" }, WALL, ids);
    expect(state.read).toHaveBeenCalledTimes(2);
    // Their cars and follows once, however many parts.
    expect(state.now).toHaveBeenCalledTimes(1);
    expect(state.now.mock.calls[0][1]).toBe("member-1");
    expect(state.read.mock.calls[0][1]).toBe("member-1");
    expect(state.read.mock.calls[0][3]).toHaveLength(100);
    expect(kept.ok && !kept.reset && kept.cards.map((c) => c.id)).toEqual([id(0), id(100)]);
    expect(kept.ok && !kept.reset && kept.gone).toHaveLength(148);
  });

  it("says the wall is to be drawn again when it is no longer the member's", async () => {
    state.now.mockResolvedValue({ cars: [], followed: [], state: { whose: "all", cat: null, sub: null }, identity: "c".repeat(64) });
    expect(await keptCards({ whose: "car:m3" }, WALL, [id(1)])).toEqual({ ok: true, reset: true });
    expect(state.read).not.toHaveBeenCalled();
  });

  it("claims nothing when the read fails: the parts stay unchecked", async () => {
    state.read.mockRejectedValue(new Error("timeout"));
    expect(await keptCards({}, WALL, [id(1)])).toEqual({ ok: false });
  });

  it("refuses a caller with no session, a malformed wall or ids, before anything is read", async () => {
    state.signedIn = false;
    expect(await keptCards({}, WALL, [id(1)])).toEqual({ ok: false });
    state.signedIn = true;
    expect(await keptCards({}, "not-a-wall", [id(1)])).toEqual({ ok: false });
    // @ts-expect-error a caller can send anything
    expect(await keptCards({}, WALL, "x")).toEqual({ ok: false });
    expect(await keptCards({}, WALL, ["not-an-id"])).toEqual({ ok: true, cards: [], gone: [] });
    expect(state.read).not.toHaveBeenCalled();
    expect(state.now).not.toHaveBeenCalled();
  });
});
