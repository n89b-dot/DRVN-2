import { readFileSync } from "node:fs";

import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * A car's first photo is its cover (Neil's ruling of 26 December 2026). The
 * database keeps a car's cover apart from its photos' order, and its
 * 'reorder' writes both in one transaction (20261230120000; proved in
 * supabase/tests/car_gallery_consistency_guard.sql). So saving an order is
 * one write here: there is no second call that could be lost, or that
 * another tab's save could get between.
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
  it("saves the order and its cover with one write", async () => {
    const result = await reorderCarImages("car-1", ["i3", "i1", "i2"]);
    expect(result).toEqual({ ok: "Order saved" });
    expect(writes()).toEqual([["reorder", { ids: ["i3", "i1", "i2"] }]]);
    // No photo is read back to be sent as the cover: the database has it.
    expect(mocks.reads.filter(([table]) => table === "car_images")).toEqual([]);
    expect(mocks.revalidated).toEqual(["/garage/car-1/edit", "/garage", "/cars/golf-r-2019"]);
  });

  it("says so when the order is refused, and writes nothing else", async () => {
    mocks.rpc.mockResolvedValueOnce({ data: null, error: { message: "Gallery changed. Refresh before reordering" } });
    const result = await reorderCarImages("car-1", ["i2", "i1"]);
    expect(result.error).toContain("Couldn't save the gallery change");
    expect(writes()).toEqual([["reorder", { ids: ["i2", "i1"] }]]);
  });

  it("the database's reorder is what writes the cover", () => {
    const sql = readFileSync("supabase/schema/functions/public.edit_car_gallery.sql", "utf8");
    const reorder = sql.slice(sql.indexOf("elsif p_operation='reorder'"), sql.indexOf("elsif p_operation='delete'"));
    expect(reorder).toContain("update public.cars set cover_image_url=v_url where id=p_car");
    expect(reorder).toContain("where i.id=ids[1] and i.car_id=p_car");
  });

  it("there is no other way to choose a cover: the action that marked one without moving it is gone", () => {
    expect("setCoverImage" in actions).toBe(false);
  });
});
