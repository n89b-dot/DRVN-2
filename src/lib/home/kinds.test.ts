import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { CATEGORIES } from "@/lib/marketplace/taxonomy";

const reportError = vi.hoisted(() => vi.fn());
vi.mock("@/lib/monitoring", () => ({ reportError }));
type Answer = { data: unknown; error: { code?: string; message: string } | null };
const db = vi.hoisted(() => ({
  answers: {} as Record<string, Answer>,
  asked: [] as { by: string; name: string; args: Record<string, unknown> }[],
  shared: [] as unknown[],
}));
const client = vi.hoisted(() => (by: string) => ({
  rpc: (name: string, args: Record<string, unknown>) => ({
    abortSignal: async (signal: AbortSignal) => {
      db.asked.push({ by, name, args });
      return signal.aborted ? { data: null, error: { code: "", message: "aborted" } } : db.answers[name];
    },
  }),
}));
vi.mock("@/lib/supabase/public", () => ({
  createPublicClient: (options: unknown) => {
    db.shared.push(options);
    return client("everyone");
  },
}));

const { HOME_KINDS, readKindsPresent } = await import("./kinds");
const member = client("member") as never;
const CAR = { make: 12, model: 340, year: 2003 };
const all = { whose: "all", followed: [], car: null } as const;
const car = { whose: "car", followed: [], car: CAR } as const;
const ok = (data: unknown): Answer => ({ data, error: null });

beforeEach(() => {
  reportError.mockReset();
  Object.assign(db, { answers: {}, asked: [], shared: [] });
});
afterEach(() => vi.unstubAllEnvs());

describe("which kinds have a part, for Home's bar", () => {
  it("names every category and part type once, few enough for the read to accept", () => {
    expect(HOME_KINDS).toContain("engine/");
    expect(HOME_KINDS).toContain("engine/internals");
    expect(new Set(HOME_KINDS).size).toBe(HOME_KINDS.length);
    expect(HOME_KINDS).toHaveLength(CATEGORIES.length + CATEGORIES.flatMap((c) => c.subcategories).length);
    expect(HOME_KINDS.length).toBeLessThanOrEqual(100);
  });

  it("All parts is the shop's one answer, from the copy every member shares and a listing clears", async () => {
    db.answers.home_shop_kinds = ok(["engine/", "engine/internals"]);
    expect(await readKindsPresent(member, all)).toEqual({ kinds: ["engine"], subs: ["engine/internals"] });
    expect(db.asked).toEqual([{ by: "everyone", name: "home_shop_kinds", args: { p_kinds: HOME_KINDS } }]);
    expect(db.shared).toEqual([{ maxAge: 60, kinds: ["listings"] }]);
  });

  it("a car dims only what the whole shop has none of: its own kinds are never read unless HOME_CAR_KINDS is on", async () => {
    db.answers.home_shop_kinds = ok(["engine/", "engine/internals", "wheels-tires/"]);
    db.answers.home_car_kinds = ok([{ kinds: ["engine/"], complete: true }]);
    for (const value of [undefined, "", "off", "ON", "true", "1"]) {
      vi.stubEnv("HOME_CAR_KINDS", value);
      db.asked = [];
      expect(await readKindsPresent(member, car), `HOME_CAR_KINDS=${value}`).toEqual({ kinds: ["engine", "wheels-tires"], subs: ["engine/internals"] });
      expect(db.asked).toEqual([{ by: "everyone", name: "home_shop_kinds", args: { p_kinds: HOME_KINDS } }]);
    }
  });

  it("a car the catalogue does not know has the shop's answer, switched on or off", async () => {
    db.answers.home_shop_kinds = ok(["engine/"]);
    for (const value of [undefined, "on"]) {
      vi.stubEnv("HOME_CAR_KINDS", value);
      db.asked = [];
      expect(await readKindsPresent(member, { ...car, car: null })).toEqual({ kinds: ["engine"], subs: [] });
      expect(db.asked.map((asked) => asked.name)).toEqual(["home_shop_kinds"]);
    }
  });

  it("switched on, a car is asked only about what the shop has, and dims what its walk saw none of", async () => {
    vi.stubEnv("HOME_CAR_KINDS", "on");
    db.answers.home_shop_kinds = ok(["engine/", "engine/internals", "wheels-tires/"]);
    db.answers.home_car_kinds = ok([{ kinds: ["engine/"], complete: true }]);
    expect(await readKindsPresent(member, car)).toEqual({ kinds: ["engine"], subs: [] });
    expect(db.asked[1]).toEqual({
      by: "member",
      name: "home_car_kinds",
      args: { p_kinds: ["engine/", "engine/internals", "wheels-tires/"], p_make: 12, p_model: 340, p_year: 2003 },
    });
  });

  it("switched on, a walk that stopped early dims only what the whole shop has none of", async () => {
    vi.stubEnv("HOME_CAR_KINDS", "on");
    db.answers.home_shop_kinds = ok(["engine/", "wheels-tires/"]);
    db.answers.home_car_kinds = ok([{ kinds: ["engine/"], complete: false }]);
    expect(await readKindsPresent(member, car)).toEqual({ kinds: ["engine", "wheels-tires"], subs: [] });
  });

  it("switched on, a car with no year is asked for every year; an empty shop needs no walk", async () => {
    vi.stubEnv("HOME_CAR_KINDS", "on");
    db.answers.home_shop_kinds = ok(["engine/"]);
    db.answers.home_car_kinds = ok([{ kinds: [], complete: true }]);
    expect(await readKindsPresent(member, { ...car, car: { ...CAR, year: null } })).toEqual({ kinds: [], subs: [] });
    expect(db.asked[1].args.p_year).toBe(0);
    db.asked = [];
    db.answers.home_shop_kinds = ok([]);
    expect(await readKindsPresent(member, car)).toEqual({ kinds: [], subs: [] });
    expect(db.asked).toHaveLength(1);
  });

  it("Following is those sellers' own", async () => {
    db.answers.home_seller_kinds = ok(["engine/", "engine/internals"]);
    expect(await readKindsPresent(member, { whose: "following", followed: ["s1"], car: null })).toEqual({ kinds: ["engine"], subs: ["engine/internals"] });
    expect(db.asked).toEqual([{ by: "member", name: "home_seller_kinds", args: { p_sellers: ["s1"] } }]);
  });

  it("not known is null, never empty: nobody followed, a failed read", async () => {
    expect(await readKindsPresent(member, { whose: "following", followed: [], car: null })).toBeNull();
    expect(db.asked).toHaveLength(0);
    vi.stubEnv("HOME_CAR_KINDS", "on");
    const failed: Answer = { data: null, error: { code: "57014", message: "timeout" } };
    db.answers = { home_shop_kinds: failed, home_seller_kinds: failed };
    expect(await readKindsPresent(member, all)).toBeNull();
    expect(await readKindsPresent(member, { whose: "following", followed: ["s1"], car: null })).toBeNull();
    db.answers = { home_shop_kinds: ok(["engine/"]), home_car_kinds: failed };
    expect(await readKindsPresent(member, car)).toBeNull();
    expect(reportError).toHaveBeenCalledTimes(3);
  });

  it("a database without the reads yet is not known, and not an error", async () => {
    db.answers.home_shop_kinds = { data: null, error: { code: "PGRST202", message: "no such function" } };
    expect(await readKindsPresent(member, all)).toBeNull();
    expect(reportError).not.toHaveBeenCalled();
  });

  it("gives up after two seconds, so a slow read never holds the page's stream open", async () => {
    vi.spyOn(AbortSignal, "timeout").mockImplementation((ms) => {
      expect(ms).toBe(2000);
      return AbortSignal.abort();
    });
    db.answers.home_shop_kinds = ok(["engine/"]);
    expect(await readKindsPresent(member, all)).toBeNull();
    vi.restoreAllMocks();
  });
});
