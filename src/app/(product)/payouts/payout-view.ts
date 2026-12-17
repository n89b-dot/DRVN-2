import type { LedgerLine } from "@/lib/payments/ledger";
import { dayKeyIn } from "@/lib/viewer-timezone";

/**
 * The money coming next on Payouts, worked out from the ledger's lines.
 *
 * - `cleared`: past the hold, on its way to Stripe: every such sale.
 * - `dated`: the earliest day a clearing sale clears, in the reader's zone,
 *   and every sale clearing that same day.
 * - `undated`: nothing dated yet (none delivered): every clearing sale,
 *   which clears after delivery.
 *
 * Null when nothing is cleared or clearing (all paid out, or on hold).
 * `title` names the part only when there is one sale.
 */
export type ComingNext = {
  kind: "cleared" | "dated" | "undated";
  cents: number;
  count: number;
  title: string | null;
  /** The day it clears, for `dated`. */
  at: string | null;
};

export function comingNext(lines: LedgerLine[], timeZone: string): ComingNext | null {
  const make = (kind: ComingNext["kind"], picked: LedgerLine[], at: string | null): ComingNext => ({
    kind,
    cents: picked.reduce((sum, line) => sum + line.payoutCents, 0),
    count: picked.length,
    title: picked.length === 1 ? picked[0].title : null,
    at,
  });
  const cleared = lines.filter((line) => line.state === "available");
  if (cleared.length) return make("cleared", cleared, null);
  const clearing = lines.filter((line) => line.state === "clearing");
  const dated = clearing.filter((line) => line.availableAt).sort((a, b) => (a.availableAt! < b.availableAt! ? -1 : 1));
  if (dated.length) {
    const day = dayKeyIn(dated[0].availableAt!, timeZone);
    return make("dated", dated.filter((line) => dayKeyIn(line.availableAt!, timeZone) === day), dated[0].availableAt);
  }
  if (clearing.length) return make("undated", clearing, null);
  return null;
}

/** "from 2 sales", or "from the Öhlins Road & Track coilovers" for one. */
export function fromSaid(next: Pick<ComingNext, "count" | "title">): string {
  return next.title ? `from the ${next.title}` : `from ${next.count} sales`;
}

/**
 * Where a cleared sale's transfer to Stripe stands, from its transfer
 * intent's status (read for the cleared lines only):
 * - `moving`: waiting its turn or being sent (holding, ready, processing).
 * - `stuck`: failed for good or needing DRVN (failed, blocked_unpayable).
 * - `unknown`: the read failed, there is no intent, or it was cancelled:
 *   the page claims nothing about it.
 */
export type TransferWord = "moving" | "stuck" | "unknown";

const MOVING = new Set(["holding", "ready", "processing"]);
const STUCK = new Set(["failed", "blocked_unpayable"]);

export function transferWord(statuses: ReadonlyMap<string, string> | null, orderId: string): TransferWord {
  const status = statuses?.get(orderId);
  if (!status) return "unknown";
  return STUCK.has(status) ? "stuck" : MOVING.has(status) ? "moving" : "unknown";
}

/** For several cleared sales at once: any stuck is stuck; only all moving is moving. */
export function clearedWord(statuses: ReadonlyMap<string, string> | null, orderIds: string[]): TransferWord {
  const words = orderIds.map((id) => transferWord(statuses, id));
  if (words.includes("stuck")) return "stuck";
  return words.length > 0 && words.every((word) => word === "moving") ? "moving" : "unknown";
}
