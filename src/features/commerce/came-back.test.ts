import { beforeEach, describe, expect, it, vi } from "vitest";

import { cameBack } from "./came-back";

const from = vi.fn();
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ from, auth: { getUser: async () => ({ data: { user: { id: "buyer" } } }) } }),
}));
vi.mock("@/lib/revalidate", () => ({ revalidatePath: vi.fn() }));

import { addPurchaseToCar } from "./add-to-car-actions";

const line = (status: string, quantity = 1) => ({ quantity, returns: { status } });

describe("a part the buyer sent back is not offered for their car", () => {
  it("leaves the part they kept on offer", () => {
    expect(cameBack({ quantity: 1, return_items: [line("completed")] })).toBe(true);
    expect(cameBack({ quantity: 1, return_items: [] })).toBe(false);
  });

  it("counts only a return that finished, and all of the part", () => {
    for (const status of ["awaiting_shipment", "in_transit", "received", "cancelled", "rejected", "expired"]) {
      expect(cameBack({ quantity: 1, return_items: [line(status)] })).toBe(false);
    }
    expect(cameBack({ quantity: 2, return_items: [line("completed")] })).toBe(false);
    expect(cameBack({ quantity: 2, return_items: [line("completed"), line("cancelled"), line("completed")] })).toBe(true);
  });
});

describe("adding a bought part to a car", () => {
  const insert = vi.fn(async () => ({ error: null }));
  const item = (return_items: unknown[]) => ({
    id: "item",
    quantity: 1,
    return_items,
    commercial_snapshot: { listing: { title: "Intercooler" } },
    orders: { buyer_id: "buyer", status: "delivered" },
  });
  const add = (return_items: unknown[]) => {
    const row: Record<string, unknown> = { order_items: item(return_items), cars: { id: "car", slug: "car", owner_id: "buyer" } };
    from.mockImplementation((table: string) => ({
      insert,
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: row[table] }) }) }),
    }));
    const form = new FormData();
    form.set("order_item_id", "item");
    form.set("car_id", "car");
    return addPurchaseToCar({}, form);
  };
  beforeEach(() => vi.clearAllMocks());

  it("refuses one sent back since the page was opened, and still adds one that was kept", async () => {
    expect(await add([line("completed")])).toEqual({ error: "You sent this part back, so it can't go on a car." });
    expect(insert).not.toHaveBeenCalled();
    expect(await add([])).toEqual({ ok: "Added to your build." });
    expect(insert).toHaveBeenCalledOnce();
  });
});
