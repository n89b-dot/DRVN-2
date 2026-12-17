import { useId, type ReactNode } from "react";

import { Block, Readout, Statement, Stepper, type StepperStep } from "@/components/ui";
import { cx } from "@/lib/format";

/**
 * OrderNext — the top of an order. It answers three questions in one block:
 * where the order is (the steps, side by side), what to do now (a two-tone
 * sentence and the action, black when it is the reader's move) and by when
 * (one Readout: "02 days", "21 hours"). One to a view, and the view's only
 * Readout.
 *
 *   <OrderNext
 *     label={<StatusChip status="paid" />}
 *     when={{ value: 2, digits: 2, unit: "days", label: "left to dispatch, in business days" }}
 *     actions={<Button live>Mark dispatched</Button>}
 *     steps={orderSteps("paid")}
 *   >
 *     <strong>Dispatch it</strong> by Thursday 18 December
 *   </OrderNext>
 *
 * The sentence is the block's heading. With nothing to do (refunded, waiting
 * on the other side) it has no action and no readout and only says where
 * things stand. `children` after the sentence (`body`) holds what the next
 * thing needs shown in place, such as a pickup pass. Which words, which
 * action and which deadline are the order page's to work out; this is only
 * the layout.
 */
export function OrderNext({
  label,
  children,
  when,
  actions,
  body,
  bodyFirst = false,
  steps,
  stepsLabel = "Where this order is",
  note,
  headingLevel = "h2",
  id,
  className,
}: {
  /** The small line above the sentence: the state (StatusChip), or words
   *  such as "Held for you". */
  label?: ReactNode;
  /** The sentence: what to do now and by when, the words that carry it in
   *  `<strong>`. */
  children: ReactNode;
  /** By when, as one large figure: a whole number with its unit, or how
   *  much (`cents`: the money coming next on Payouts), and the
   *  grey words that say what it counts. */
  when?:
    | { value: number | null | undefined; digits?: number; unit: string; label: ReactNode; cents?: never }
    /** Or how much: money in cents, with no unit ("$7,245" from 2 sales). */
    | { cents: number | null | undefined; label: ReactNode; value?: never; digits?: never; unit?: never };
  /** The action, and any grey ones beside it. */
  actions?: ReactNode;
  /** What the next thing needs shown in place (a pickup pass). */
  body?: ReactNode;
  /** The black move is in the body: draw it before the actions, which are
   *  then the grey ones. */
  bodyFirst?: boolean;
  /** Where the order is: `orderSteps(...)`. */
  steps?: StepperStep[];
  /** The steps' accessible name. */
  stepsLabel?: string;
  /** One grey line at the foot. */
  note?: ReactNode;
  /** The sentence's heading level on the page. */
  headingLevel?: "h1" | "h2";
  /** For a link that brings the reader here. */
  id?: string;
  /** Layout only: margins. */
  className?: string;
}) {
  const headingId = useId();
  const money = when?.cents !== undefined;
  const figure = when && (money ? when.cents != null && Number.isSafeInteger(when.cents) : when.value != null && Number.isSafeInteger(when.value));
  return (
    <Block as="section" id={id} aria-labelledby={headingId} className={cx("onext", bodyFirst && body != null && "onext--body-first", className)}>
      <div className="onext__say">
        {label ? <div className="onext__label">{label}</div> : null}
        <Statement as={headingLevel} size="m" id={headingId}>
          {children}
        </Statement>
      </div>
      {figure ? (
        <p className="onext__when">
          <span className="onext__figure">
            {money ? (
              <Readout cents={when.cents} size="xl" />
            ) : (
              <>
                <Readout value={when.value} digits={when.digits} size="xl" />
                <span className="onext__unit">{when.unit}</span>
              </>
            )}
          </span>
          <span className="onext__whenlabel">{when.label}</span>
        </p>
      ) : null}
      {actions ? <div className="onext__act">{actions}</div> : null}
      {body ? <div className="onext__body">{body}</div> : null}
      {steps?.length ? <Stepper flow="row" label={stepsLabel} steps={steps} className="onext__steps" /> : null}
      {note ? <p className="onext__note">{note}</p> : null}
    </Block>
  );
}
