import { describe, expect, it } from "vitest";

import { returnDeliveryVerdict, SELLER_INSPECT_HOURS } from "./return-policy";

// Round 9 (1): a return's delivery starts the seller's inspection clock only
// when its tracking moved after the return was opened, and the clock runs
// from when DRVN learned of the delivery, never the carrier's older date.

const OPENED = "2026-12-10T12:00:00.000Z";
const NOW = new Date("2026-12-20T09:00:00.000Z");
const scan = (state: string, occurredAt: string) => ({ state, occurredAt });
/** Delivered where this return was to go (the timing checks below). */
const TIED = { destination: "postcode" as const, onDrvnLabel: false };
const MOVED = {
  openedAt: OPENED,
  deliveredAt: "2026-12-14T10:00:00.000Z",
  events: [scan("in_transit", "2026-12-12T08:00:00.000Z"), scan("delivered", "2026-12-14T10:00:00.000Z")],
  now: NOW,
};

describe("a return's delivery (Round 9, 1)", () => {
  it("counts when the parcel moved after the return was opened, with 48 hours from now", () => {
    const verdict = returnDeliveryVerdict({
      openedAt: OPENED,
      deliveredAt: "2026-12-14T10:00:00.000Z",
      events: [scan("in_transit", "2026-12-12T08:00:00.000Z"), scan("delivered", "2026-12-14T10:00:00.000Z")],
      now: NOW,
      ...TIED,
    });
    expect(verdict).toEqual({
      verified: true,
      deliveredAt: "2026-12-14T10:00:00.000Z",
      sellerRespondBy: new Date(NOW.getTime() + SELLER_INSPECT_HOURS * 3_600_000).toISOString(),
    });
  });

  it("goes to review on a final scan with no movement before it", () => {
    const verdict = returnDeliveryVerdict({
      openedAt: OPENED,
      deliveredAt: "2026-12-14T10:00:00.000Z",
      events: [scan("delivered", "2026-12-14T10:00:00.000Z")],
      now: NOW,
      ...TIED,
    });
    expect(verdict.verified).toBe(false);
  });

  it("goes to review when every movement came before the return was opened", () => {
    const verdict = returnDeliveryVerdict({
      openedAt: OPENED,
      deliveredAt: "2026-12-09T10:00:00.000Z",
      events: [scan("in_transit", "2026-12-08T08:00:00.000Z"), scan("delivered", "2026-12-09T10:00:00.000Z")],
      now: NOW,
      ...TIED,
    });
    expect(verdict.verified).toBe(false);
  });

  it("goes to review when the carrier dates the delivery before the movement it follows", () => {
    const verdict = returnDeliveryVerdict({
      openedAt: OPENED,
      deliveredAt: "2026-12-11T10:00:00.000Z",
      events: [scan("in_transit", "2026-12-12T08:00:00.000Z")],
      now: NOW,
      ...TIED,
    });
    expect(verdict.verified).toBe(false);
  });

  it("goes to review when it can't tell when the return was opened", () => {
    const verdict = returnDeliveryVerdict({
      openedAt: null,
      deliveredAt: null,
      events: [scan("in_transit", "2026-12-12T08:00:00.000Z")],
      now: NOW,
      ...TIED,
    });
    expect(verdict.verified).toBe(false);
  });
});

describe("timing alone is not proof (Round 9, A2 2)", () => {
  it("goes to review when the tracker doesn't say where it was delivered", () => {
    expect(returnDeliveryVerdict({ ...MOVED, destination: "missing", onDrvnLabel: false }).verified).toBe(false);
  });

  it("goes to review when it was delivered somewhere else", () => {
    expect(returnDeliveryVerdict({ ...MOVED, destination: "mismatch", onDrvnLabel: false }).verified).toBe(false);
  });

  it("never counts by city alone: a same-named city elsewhere goes to review (Round 9, review five, 2)", () => {
    expect(returnDeliveryVerdict({ ...MOVED, destination: "city", onDrvnLabel: false }).verified).toBe(false);
  });

  it("counts on a label DRVN issued for this return, with no destination reported", () => {
    expect(returnDeliveryVerdict({ ...MOVED, destination: "missing", onDrvnLabel: true }).verified).toBe(true);
  });

  it("still needs the movement on a DRVN label", () => {
    expect(
      returnDeliveryVerdict({ ...MOVED, events: [scan("delivered", "2026-12-14T10:00:00.000Z")], destination: "postcode", onDrvnLabel: true })
        .verified
    ).toBe(false);
  });
});
