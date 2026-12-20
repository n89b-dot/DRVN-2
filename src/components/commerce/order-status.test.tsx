import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { StatusChip, orderSteps, statusTone, statusWord } from "./order-status";

const said = (steps: ReturnType<typeof orderSteps>) => steps.map((step) => `${step.label}:${step.state}`);

describe("orderSteps: a step not yet done never reads as done (7.1a)", () => {
  it("names work still to come as work, and finished steps as done", () => {
    expect(said(orderSteps("pending"))).toEqual(["Placed:done", "Payment:now", "Dispatch:todo", "Delivery:todo"]);
    expect(said(orderSteps("paid"))).toEqual(["Placed:done", "Paid:done", "Dispatch:now", "Delivery:todo"]);
    expect(said(orderSteps("shipped"))).toEqual(["Placed:done", "Paid:done", "Dispatched:done", "Delivery:now"]);
    expect(said(orderSteps("delivered"))).toEqual(["Placed:done", "Paid:done", "Dispatched:done", "Delivered:done"]);
    expect(said(orderSteps("completed"))).toEqual(["Placed:done", "Paid:done", "Dispatched:done", "Delivered:done"]);
  });

  it("collects in person with a handover in place of dispatch and delivery", () => {
    expect(said(orderSteps("paid", { collection: true }))).toEqual(["Placed:done", "Paid:done", "Handover:now"]);
    expect(said(orderSteps("delivered", { collection: true }))).toEqual(["Placed:done", "Paid:done", "Handed over:done"]);
  });

  it("ends at the stop when nothing more is coming", () => {
    expect(said(orderSteps("payment_failed"))).toEqual(["Placed:done", "Not paid:stop"]);
    expect(said(orderSteps("cancelled"))).toEqual(["Placed:done", "Cancelled:stop"]);
    expect(said(orderSteps("refunded"))).toEqual(["Placed:done", "Paid:done", "Refunded:stop"]);
    expect(said(orderSteps("cancelled", { collection: true }))).toEqual(["Placed:done", "Cancelled:stop"]);
  });

  it("keeps the steps still to come in a dispute, since the order may go on", () => {
    expect(said(orderSteps("disputed", { progressStatus: "paid" }))).toEqual(["Placed:done", "Paid:done", "In dispute:stop", "Delivery:todo"]);
    expect(said(orderSteps("disputed", { progressStatus: "shipped" }))).toEqual([
      "Placed:done",
      "Paid:done",
      "Dispatched:done",
      "In dispute:stop",
    ]);
  });

  it("adds the stop after the last step when every step was reached", () => {
    expect(said(orderSteps("disputed", { progressStatus: "delivered" }))).toEqual([
      "Placed:done",
      "Paid:done",
      "Dispatched:done",
      "Delivered:done",
      "In dispute:stop",
    ]);
  });
});

describe("StatusChip: the colour on the dot, the word in ink (7.1a)", () => {
  it("gives each state its colour", () => {
    expect(["paid", "delivered", "completed", "accepted"].map(statusTone)).toEqual(["ok", "ok", "ok", "ok"]);
    expect(["pending", "requires_action", "open", "countered", "disputed"].map(statusTone)).toEqual(Array(5).fill("warn"));
    expect(statusTone("shipped")).toBe("info");
    expect(statusTone("payment_failed")).toBe("quiet");
    expect(["cancelled", "refunded", "declined", "expired", "withdrawn"].map(statusTone)).toEqual(Array(5).fill("quiet"));
  });

  it("says the state in sentence case, and Late in amber", () => {
    expect(renderToStaticMarkup(<StatusChip status="requires_action" />)).toBe(
      '<span class="statusword statusword--warn"><span class="said"><span class="said__now">Requires action</span></span></span>',
    );
    expect(renderToStaticMarkup(<StatusChip status="shipped" late />)).toBe('<span class="statusword statusword--warn"><span class="said"><span class="said__now">Late</span></span></span>');
  });

  it("says another thing's state in its own words and colour (7.2b)", () => {
    const html = renderToStaticMarkup(<StatusChip tone="info">Clearing</StatusChip>);
    expect(html).toBe('<span class="statusword statusword--info"><span class="said"><span class="said__now">Clearing</span></span></span>');
  });
});

describe("statusWord: one set of words for a state (7.1b)", () => {
  it("says a state in sentence case, the words StatusChip draws", () => {
    expect(statusWord("requires_action")).toBe("Requires action");
    // Walk-through issue 3: never paid, not failed.
    expect(statusWord("payment_failed")).toBe("Not paid");
    expect(statusWord("paid", { late: true })).toBe("Late");
    expect(renderToStaticMarkup(<StatusChip status="requires_action" />)).toContain(">Requires action<");
  });
});
