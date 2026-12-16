import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/monitoring", () => ({ reportError: vi.fn() }));

import { CAR_COUNTS_MOST, countPartsForCars, partsForItLine } from "./part-count";

type Args = Record<string, unknown>;

function client(answer: (args: Args) => { data: number | null; error: { message: string } | null }) {
  const calls: Args[] = [];
  const supabase = {
    rpc: vi.fn(async (name: string, args: Args) => {
      expect(name).toBe("marketplace_count");
      calls.push(args);
      return answer(args);
    }),
  };
  return { supabase: supabase as never, calls };
}

const car = (id: string, make: number | null, model: number | null, year: number | null) => ({
  id,
  catalog_make_id: make,
  catalog_model_id: model,
  year,
});

describe("countPartsForCars (G-7)", () => {
  it("counts each car once, leaving out the member's own parts, one past the cap", async () => {
    const { supabase, calls } = client(() => ({ data: 7, error: null }));
    const counts = await countPartsForCars(supabase, "me", [car("a", 8, 531, 2018)]);
    expect(counts.get("a")).toBe(7);
    expect(calls).toEqual([{ p_vehicle: "8-531", p_vyear: 2018, p_not_seller: "me", p_cap: 100 }]);
  });

  it("two cars of one model and year share one read", async () => {
    const { supabase, calls } = client(() => ({ data: 3, error: null }));
    const counts = await countPartsForCars(supabase, "me", [car("a", 8, 531, 2018), car("b", 8, 531, 2018), car("c", 8, 531, null)]);
    expect(calls).toHaveLength(2);
    expect([counts.get("a"), counts.get("b"), counts.get("c")]).toEqual([3, 3, 3]);
  });

  it("a car the catalogue doesn't know is not counted", async () => {
    const { supabase, calls } = client(() => ({ data: 1, error: null }));
    const counts = await countPartsForCars(supabase, "me", [car("typed", null, null, 1999)]);
    expect(calls).toHaveLength(0);
    expect(counts.has("typed")).toBe(false);
  });

  it("a failed count drops that car's number and keeps the others", async () => {
    const { supabase } = client((args) => (args.p_vehicle === "1-1" ? { data: null, error: { message: "down" } } : { data: 2, error: null }));
    const counts = await countPartsForCars(supabase, "me", [car("bad", 1, 1, 2000), car("good", 2, 2, 2000)]);
    expect(counts.has("bad")).toBe(false);
    expect(counts.get("good")).toBe(2);
  });

  it("asks for at most CAR_COUNTS_MOST different cars", async () => {
    const { supabase, calls } = client(() => ({ data: 1, error: null }));
    const many = Array.from({ length: CAR_COUNTS_MOST + 5 }, (_, i) => car(`c${i}`, 1, i + 1, 2000));
    const counts = await countPartsForCars(supabase, "me", many);
    expect(calls).toHaveLength(CAR_COUNTS_MOST);
    expect(counts.size).toBe(CAR_COUNTS_MOST);
  });
});

describe("partsForItLine", () => {
  it("says the count in words, 99+ past the cap, and nothing without a number", () => {
    expect(partsForItLine(1)).toBe("1 part listed for it");
    expect(partsForItLine(7)).toBe("7 parts listed for it");
    expect(partsForItLine(100)).toBe("99+ parts listed for it");
    expect(partsForItLine(0)).toBe("Nothing listed for it yet");
    expect(partsForItLine(null)).toBeNull();
    expect(partsForItLine(undefined)).toBeNull();
  });

  it("narrows to a category and subcategory when Home asks it to", async () => {
    const { supabase, calls } = client(() => ({ data: 3, error: null }));
    const counts = await countPartsForCars(supabase, "me", [car("a", 8, 531, 2018)], { cat: "brakes", sub: null });
    expect(counts.get("a")).toBe(3);
    expect(calls).toEqual([{ p_vehicle: "8-531", p_vyear: 2018, p_category: "brakes", p_subcategory: "", p_not_seller: "me", p_cap: 100 }]);
  });
});
