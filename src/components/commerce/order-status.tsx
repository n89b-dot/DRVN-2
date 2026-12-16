import type { ReactNode } from "react";
import type { StepperStep } from "@/components/ui";
import type { OrderStatus } from "@/lib/database.types";

/**
 * Order/offer lifecycle presentation — shared by Orders, Offers and the
 * seller ledger. Moved out of the Orders route: a status chip used by three
 * surfaces is a commerce domain pattern, not an Orders implementation detail.
 */

/**
 * The order lifecycle as a pipeline. Uses `.pipe`, which shipped in the
 * Livesheet stylesheet and had no call site — the product previously showed a
 * single status chip and nothing about where an order actually was.
 */
const STAGES: { key: string; label: string; reached: OrderStatus[] }[] = [
  { key: "placed", label: "Placed", reached: ["pending", "requires_action", "paid", "shipped", "delivered", "completed", "refunded", "disputed"] },
  { key: "paid", label: "Paid", reached: ["paid", "shipped", "delivered", "completed", "refunded", "disputed"] },
  { key: "shipped", label: "Dispatched", reached: ["shipped", "delivered", "completed"] },
  { key: "delivered", label: "Delivered", reached: ["delivered", "completed"] },
];

const TERMINAL: Partial<Record<OrderStatus, string>> = {
  cancelled: "Cancelled",
  payment_failed: "Payment failed",
  refunded: "Refunded",
  disputed: "In dispute",
};

export function OrderPipeline({
  status,
  progressStatus,
}: {
  status: OrderStatus;
  /**
   * The furthest ordinary stage the order actually reached before it was
   * disputed or refunded — `orders.pre_dispute_status` (migration 0014, NOT
   * applied). Without this, a disputed order that had already shipped and
   * been delivered rendered as stuck at "Paid", because `disputed`/`refunded`
   * only appear in the placed/paid stages below. A pre-dispatch refund has no
   * such stage to fall back to, so it correctly still reads as stuck at paid.
   */
  progressStatus?: OrderStatus | null;
}) {
  const terminal = TERMINAL[status];

  if (terminal && status !== "refunded" && status !== "disputed") {
    return (
      <span className="pipe">
        <span className="pip" />
        <span className="lbl">{terminal}</span>
      </span>
    );
  }

  const effective = progressStatus ?? status;
  const currentIndex = STAGES.reduce(
    (last, stage, index) => (stage.reached.includes(effective) ? index : last),
    -1
  );

  return (
    <span className="pipe" role="img" aria-label={`Order status: ${terminal ?? STAGES[currentIndex]?.label ?? "placed"}`}>
      {STAGES.map((stage, index) => (
        <span key={stage.key} className={`pip ${index <= currentIndex ? "is-on" : ""}`} />
      ))}
      <span className="lbl">{terminal ?? STAGES[currentIndex]?.label ?? "Placed"}</span>
    </span>
  );
}

/** The four quiet order colours (DESIGN.md), or `quiet` for a state that is
 *  simply over (cancelled, refunded, declined, expired): a grey dot. */
export type StatusTone = "ok" | "warn" | "info" | "danger" | "quiet";

/** The colour of an order/offer lifecycle state's dot. Green: done, paid,
 *  delivered. Amber: money held or something due. Blue: on its way. Deep
 *  red: failed. */
export function statusTone(status: string): StatusTone {
  if (["paid", "delivered", "completed", "accepted"].includes(status)) return "ok";
  if (["pending", "requires_action", "open", "countered", "disputed", "late"].includes(status)) return "warn";
  if (status === "shipped") return "info";
  if (status === "payment_failed") return "danger";
  return "quiet";
}

const WORDS: Record<string, string> = { late: "Late" };

/** The words for an order or offer state, in sentence case ("Requires
 *  action"): what StatusChip says, and what a filter for that state says,
 *  so a filter and the rows it finds read the same. */
export function statusWord(status: string, { late = false }: { late?: boolean } = {}): string {
  const key = late ? "late" : status;
  const words = WORDS[key] ?? key.replace(/_/g, " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** Order/offer status as a word in ink after a dot in its colour (the
 *  colour is on the dot only, so an amber word never reads brown). Sentence
 *  case ("Requires action"), from `statusWord`. `late`: the order is paid or
 *  on its way and past the date it should have arrived by, said "Late" in
 *  amber.
 *
 *  Another thing's state (a sale's payout, a listing) gives its own words
 *  and `tone`: `<StatusChip tone="info">Clearing</StatusChip>`. Which word
 *  and which colour are the page's to work out. */
export function StatusChip(
  props: { status: string; late?: boolean; tone?: never; children?: never } | { tone: StatusTone; children: ReactNode; status?: never; late?: never },
) {
  if (props.children !== undefined) {
    return <span className={`statusword statusword--${props.tone}`}>{props.children}</span>;
  }
  const late = props.late ?? false;
  const key = late ? "late" : props.status!;
  return (
    <span className={`statusword statusword--${statusTone(key)}`}>
      {statusWord(props.status!, { late })}
    </span>
  );
}

type Stage = { done: string; todo: string; reached: OrderStatus[] };
const PLACED: Stage = { done: "Placed", todo: "Placed", reached: [] };
const PAID: Stage = { done: "Paid", todo: "Payment", reached: ["paid", "shipped", "delivered", "completed", "refunded", "disputed"] };
const SHIPPING_STAGES: Stage[] = [
  PLACED,
  PAID,
  { done: "Dispatched", todo: "Dispatch", reached: ["shipped", "delivered", "completed"] },
  { done: "Delivered", todo: "Delivery", reached: ["delivered", "completed"] },
];
const COLLECTION_STAGES: Stage[] = [PLACED, PAID, { done: "Handed over", todo: "Handover", reached: ["delivered", "completed"] }];

/**
 * Where an order is, as the steps of a Stepper (`flow="row"`). A finished
 * step is named as done (Placed, Paid, Dispatched, Delivered); the current
 * step and those to come are named as work (Payment, Dispatch, Delivery,
 * Handover), so nothing not yet done reads as done. An order that stopped
 * (Cancelled, Payment failed, Refunded, In dispute) shows the stop in place
 * of the step it stopped before. After Cancelled, Payment failed or Refunded
 * nothing more is coming, so the steps end at the stop; In dispute keeps the
 * steps still to come, since the order may go on.
 *
 * `progressStatus` is the furthest ordinary state a refunded or disputed
 * order reached first (`orders.pre_dispute_status`). `collection`: collected
 * in person, so Handover in place of Dispatch and Delivery.
 */
export function orderSteps(
  status: OrderStatus,
  { progressStatus, collection = false }: { progressStatus?: OrderStatus | null; collection?: boolean } = {},
): StepperStep[] {
  const stages = collection ? COLLECTION_STAGES : SHIPPING_STAGES;
  const stop = TERMINAL[status];
  const effective = progressStatus ?? status;
  const last = stages.reduce((reached, stage, index) => (stage.reached.includes(effective) ? index : reached), 0);
  const final = stop !== undefined && status !== "disputed";
  const steps: StepperStep[] = stages.flatMap((stage, index): StepperStep[] => {
    if (index <= last) return [{ label: stage.done, state: "done" }];
    if (index === last + 1) return [stop ? { label: stop, state: "stop" } : { label: stage.todo, state: "now" }];
    return final ? [] : [{ label: stage.todo, state: "todo" }];
  });
  if (stop && last === stages.length - 1) steps.push({ label: stop, state: "stop" });
  return steps;
}
