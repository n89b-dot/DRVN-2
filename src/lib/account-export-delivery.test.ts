import { describe, expect, it } from "vitest";

import { ORDER_DELIVERY_FIELDS, withholdUnpaidDelivery } from "./account-export-delivery";

const row = (id: string, buyer: string, seller: string) => ({
  id,
  buyer_id: buyer,
  seller_id: seller,
  status: "pending",
  ship_name: "Bea Buyer",
  ship_line1: "10 Main Street",
  ship_phone: "+15550100",
});

describe("a seller's export and the buyer's delivery details (round 9, finding 7)", () => {
  it("names every delivery column", () => {
    expect([...ORDER_DELIVERY_FIELDS].sort()).toEqual(
      ["accepted_checkout_shipping", "ship_city", "ship_country", "ship_line1", "ship_line2", "ship_name", "ship_phone", "ship_postcode", "ship_state"]
    );
  });

  it("withholds them from the seller of an order never paid, and keeps them once paid or for the buyer", () => {
    const [unpaid, paid, bought] = withholdUnpaidDelivery(
      [row("o1", "buyer", "me"), row("o2", "buyer", "me"), row("o3", "me", "seller")],
      "me",
      new Set(["o2"])
    );
    expect(unpaid).toMatchObject({ id: "o1", status: "pending", ship_name: null, ship_line1: null, ship_phone: null });
    expect(paid).toMatchObject({ ship_name: "Bea Buyer", ship_line1: "10 Main Street" });
    expect(bought).toMatchObject({ ship_name: "Bea Buyer" });
  });
});
