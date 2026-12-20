import { renderToStaticMarkup } from "react-dom/server";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The console Overview's sentence says everything waiting for a person:
 * disputes, reports and the money needing a human (open recoveries and stuck
 * transfers), leaving out any that is zero (7.3a).
 */

const mocks = vi.hoisted(() => ({ overview: {} as Record<string, number | null> }));

vi.mock("@/lib/admin/queries", () => ({ getOverview: async () => mocks.overview, DISPUTE_SLA_DAYS: 4 }));
vi.mock("next/link", () => ({ default: ({ href, children }: { href: string; children: ReactNode }) => <a href={href}>{children}</a> }));

const { default: AdminOverviewPage } = await import("./page");
const { waitingAfterFirst, waitingPhrases } = await import("./waiting");

const quiet = {
  openDisputes: 0,
  disputesOverSla: 0,
  oldestDisputeDays: null,
  openReports: 0,
  openRecoveries: 0,
  stuckTransfers: 0,
  stuckCarryPayouts: 0,
  failingRefunds: 0,
  orders7d: 0,
  orders7dPrev: 0,
  gmv7dCents: 0,
  gmv7dPrevCents: 0,
  fees7dCents: 0,
  fees7dPrevCents: 0,
  refunds7dCents: 0,
  refunds7dPrevCents: 0,
  suspendedSellers: 0,
  removedListings: 0,
};

const sentence = async () => {
  const html = renderToStaticMarkup(await AdminOverviewPage());
  const h = html.match(/<h1[^>]*>(.*?)<\/h1>/)?.[1] ?? html.match(/class="statement[^"]*"[^>]*>(.*?)<\/(h1|p|div)>/)?.[1] ?? "";
  return h.replace(/<[^>]+>/g, "").replace(/&#x27;/g, "'");
};

beforeEach(() => {
  mocks.overview = { ...quiet };
});

describe("Overview's sentence (7.3a)", () => {
  it("counts money needing a human, even when nothing else waits", async () => {
    mocks.overview = { ...quiet, openRecoveries: 1, stuckTransfers: 1 };
    expect(await sentence()).toBe("2 payments are waiting.");
  });

  it("counts a stuck seller credit payout and a failed refund as money waiting, as Payments does", async () => {
    mocks.overview = { ...quiet, stuckCarryPayouts: 1, failingRefunds: 1 };
    expect(await sentence()).toBe("2 payments are waiting.");
  });

  it("leaves out what is zero", async () => {
    mocks.overview = { ...quiet, openReports: 3, stuckTransfers: 2 };
    expect(await sentence()).toBe("3 reports and 2 payments are waiting.");
  });

  it("names all three when all three wait", async () => {
    mocks.overview = { ...quiet, openDisputes: 1, openReports: 3, openRecoveries: 2 };
    expect(await sentence()).toBe("1 dispute, 3 reports and 2 payments are waiting.");
  });

  it("says one is waiting in the singular", async () => {
    mocks.overview = { ...quiet, openDisputes: 1 };
    expect(await sentence()).toBe("1 dispute is waiting.");
  });

  it("says Nothing is waiting only when all three are zero", async () => {
    expect(await sentence()).toBe("Nothing is waiting.");
  });
});

describe("waitingPhrases", () => {
  it("drops zeros and keeps the order disputes, reports, payments", () => {
    expect(waitingPhrases({ disputes: 0, reports: 1, payments: 4 })).toEqual(["1 report", "4 payments"]);
    expect(waitingAfterFirst(["a", "b", "c"])).toBe(", b and c");
    expect(waitingAfterFirst(["a"])).toBe("");
  });
});
