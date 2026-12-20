import { describe, expect, it } from "vitest";

import { deliveryState } from "./delivery-state";

const address = {
  name: "Bea Buyer",
  line1: "10 Main Street",
  line2: null,
  city: "Springfield",
  state: null,
  postcode: "12345",
  country: "US",
  phone: null,
};
const base = { isCollection: false, isSeller: true, paymentStatus: null, rows: [], failed: false };

describe("the order page's Delivery (round 9, finding 7)", () => {
  it("tells a seller the address comes once the buyer has paid", () => {
    expect(deliveryState(base)).toEqual({ kind: "after_payment" });
    expect(deliveryState({ ...base, paymentStatus: "failed" })).toEqual({ kind: "after_payment" });
  });

  it("shows the address it was given", () => {
    expect(deliveryState({ ...base, paymentStatus: "succeeded", rows: [address] })).toEqual({ kind: "address", address });
    expect(deliveryState({ ...base, isSeller: false, rows: [address] })).toEqual({ kind: "address", address });
  });

  it("says a failed read, never no address", () => {
    expect(deliveryState({ ...base, paymentStatus: "succeeded", rows: null, failed: true })).toEqual({ kind: "unread" });
  });

  it("says no address only when a paid order or the buyer's own has none", () => {
    expect(deliveryState({ ...base, paymentStatus: "succeeded" })).toEqual({ kind: "none" });
    expect(deliveryState({ ...base, isSeller: false })).toEqual({ kind: "none" });
    expect(deliveryState({ ...base, isCollection: true })).toEqual({ kind: "collection" });
  });
});
