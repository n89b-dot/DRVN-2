import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * A car's first photo is its cover (Neil's ruling of 26 December 2026). The
 * database keeps a car's cover apart from its photos' order, so saving an
 * order writes both: the order, then the photo now first as the cover.
 */

const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
  firstUrl: "https://img.test/first.jpg" as string | null,
  reads: [] as unknown[][],
  revalidated: [] as string[],
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/revalidate", () => ({ revalidatePath: (path: string) => mocks.revalidated.push(path) }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("@/lib/analytics", () => ({ capture: vi.fn() }));
vi.mock("@/lib/monitoring", () => ({ reportError: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({ rpc: mocks.rpc }) }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: "owner" } } }) },
    rpc: mocks.rpc,
    from: (table: string) => {
      const builder: Record<string, unknown> = {};
      for (const method of ["select", "eq"]) {
        builder[method] = (...args: unknown[]) => {
          mocks.reads.push([table, method, ...args]);
          return builder;
        };
      }
      builder.maybeSingle = async () => ({
        data: table === "car_images" ? (mocks.firstUrl ? { url: mocks.firstUrl } : null) : { slug: "golf-r-2019" },
        error: null,
      });
      return builder;
    },
  }),
}));

const { reorderCarImages } = await import("./actions");
const actions = await import("./actions");

const writes = () => mocks.rpc.mock.calls.map(([, args]) => [args.p_operation, args.p_payload]);

beforeEach(() => {
  mocks.rpc.mockReset();
  mocks.rpc.mockResolvedValue({ data: { ok: true }, error: null });
  mocks.firstUrl = "https://img.test/first.jpg";
  mocks.reads.length = 0;
  mocks.revalidated.length = 0;
});

describe("saving the order of a car's photos: the saved cover is the first photo", () => {
  it("saves the order, then writes the photo now first as the cover", async () => {
    const result = await reorderCarImages("car-1", ["i3", "i1", "i2"]);
    expect(result).toEqual({ ok: "Order saved" });
    expect(writes()).toEqual([
      ["reorder", { ids: ["i3", "i1", "i2"] }],
      ["cover", { url: "https://img.test/first.jpg" }],
    ]);
    // The cover is the first id's own photo, read from this car's gallery.
    expect(mocks.reads).toContainEqual(["car_images", "eq", "id", "i3"]);
    expect(mocks.reads).toContainEqual(["car_images", "eq", "car_id", "car-1"]);
    expect(mocks.revalidated).toEqual(["/garage/car-1/edit", "/garage", "/cars/golf-r-2019"]);
  });

  it("leaves the cover alone when the order is refused", async () => {
    mocks.rpc.mockResolvedValueOnce({ data: null, error: { message: "Gallery changed. Refresh before reordering" } });
    const result = await reorderCarImages("car-1", ["i2", "i1"]);
    expect(result.error).toContain("Couldn't save the gallery change");
    expect(result.orderSaved).toBeUndefined();
    expect(writes()).toEqual([["reorder", { ids: ["i2", "i1"] }]]);
  });

  it("says so when the cover could not be written, and the same order sent again finishes it", async () => {
    mocks.rpc.mockResolvedValueOnce({ data: { ok: true }, error: null });
    mocks.rpc.mockResolvedValueOnce({ data: null, error: { message: "Cover update was not permitted" } });
    const result = await reorderCarImages("car-1", ["i2", "i1"]);
    expect(result.error).toContain("Couldn't save the gallery change");
    // The order did save, and says so, so the page goes on showing it.
    expect(result.orderSaved).toBe(true);
    // The order did change, so the pages are drawn again either way.
    expect(mocks.revalidated).toContain("/garage/car-1/edit");

    expect(await reorderCarImages("car-1", ["i2", "i1"])).toEqual({ ok: "Order saved" });
    expect(writes().slice(-2)).toEqual([
      ["reorder", { ids: ["i2", "i1"] }],
      ["cover", { url: "https://img.test/first.jpg" }],
    ]);
  });

  // A read hands back the address a browser is given: a signed link for a
  // private car, a public copy for a public one. The database compares the
  // cover with the address it stores, so either would be refused as "not a
  // photo from this gallery" and the cover would never follow the order.
  it.each([
    ["a public car's copy", "https://db.test/storage/v1/object/public/public-car-images/owner/car-1/3.webp"],
    ["a private car's signed link", "https://db.test/storage/v1/object/sign/car-images/owner/car-1/3.webp?token=abc.def"],
    ["the stored address itself", "https://db.test/storage/v1/object/public/car-images/owner/car-1/3.webp"],
  ])("writes the cover under the address the database stores, given %s", async (_what, read) => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://db.test");
    mocks.firstUrl = read;
    try {
      expect(await reorderCarImages("car-1", ["i3", "i1"])).toEqual({ ok: "Order saved" });
      expect(writes().at(-1)).toEqual(["cover", { url: "https://db.test/storage/v1/object/public/car-images/owner/car-1/3.webp" }]);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("there is no other way to choose a cover: the action that marked one without moving it is gone", () => {
    expect("setCoverImage" in actions).toBe(false);
  });
});
