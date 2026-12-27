import { describe, expect, it } from "vitest";

import { orderHref, ordersListHref } from "./list-link";

describe("an order keeps the list's filters, there and back (B15)", () => {
  it("opens from the plain list at its plain address", () => {
    expect(orderHref("o1", {})).toBe("/orders/o1");
    expect(orderHref("o1", { page: "1" })).toBe("/orders/o1");
  });

  it("carries the state and the page the list is on", () => {
    expect(orderHref("o1", { state: "active", page: "3" })).toBe("/orders/o1?state=active&page=3");
    expect(orderHref("o1", { status: "payment_failed" })).toBe("/orders/o1?status=payment_failed");
    // The list reads `02` as page 2, so the way there and back does too.
    expect(orderHref("o1", { page: "02" })).toBe("/orders/o1?page=2");
    expect(ordersListHref("sales", { page: "02" })).toBe("/orders?view=sales&page=2");
    expect(ordersListHref("sales", { page: "0000002" })).toBe("/orders?view=sales&page=2");
  });

  it("goes back to the side the order is on, with what it carried", () => {
    expect(ordersListHref("sales", {})).toBe("/orders?view=sales");
    expect(ordersListHref("purchases", { state: "active", page: "3" })).toBe("/orders?view=purchases&state=active&page=3");
  });

  it("drops anything that is not a short word or a page number", () => {
    expect(ordersListHref("sales", { state: "Active now", status: "<script>", page: "-2" })).toBe("/orders?view=sales");
    expect(ordersListHref("sales", { page: "abc" })).toBe("/orders?view=sales");
    expect(orderHref("o1", { state: "a".repeat(41), page: "0" })).toBe("/orders/o1");
  });
});
