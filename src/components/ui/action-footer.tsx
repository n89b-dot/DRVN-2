import type { ReactNode } from "react";

import { cx } from "@/lib/format";
import { Badge } from "./badge";
import { Icon } from "./icons";
import { FieldError } from "./field-message";

/**
 * The commit row of an editing surface — the `.saverow` recipe as a
 * component: aux action anchored left, status and the primary action on the
 * right; compact widths stack the three deliberately (aux, then status as a
 * line of its own, then a full-width 40px commit) instead of letting flex
 * wrap decide.
 *
 * `floating`: a white bar that floats at the foot of the screen while its
 * form is on screen, at every width: what state the work is in on the left
 * (`aux`, with `auxLine` under it), the actions on the right. It is a named
 * region (`label`). On a phone the small line goes and the buttons keep
 * their size; at 350px and narrower the buttons share the bar's width. On a
 * short screen it scrolls with the page instead of floating. One form has
 * one commit, so a floating footer replaces a MobileActionBar, never joins it.
 *
 * Status is part of the contract, not a per-page improvisation: `ok` renders
 * the confirmation chip (`role="status"`), `error` the live error line
 * (`role="alert"`).
 */
export function ActionFooter({
  aux,
  auxLine,
  status,
  floating = false,
  label,
  className,
  children,
}: {
  /** Left-anchored quiet action ("+ Add a line manually"), or with `floating` the state of the work ("Draft, not public yet"). */
  aux?: ReactNode;
  /** `floating` only: a smaller line under `aux`, left out on a phone. */
  auxLine?: ReactNode;
  /** `message` may carry a link to the fix (Set up payouts →). */
  status?: { kind: "ok" | "error"; message: ReactNode } | null;
  /** Float at the foot of the screen while the form is on screen. */
  floating?: boolean;
  /** `floating` only: the bar's name as a region ("Publish listing"). */
  label?: string;
  /** Layout only. */
  className?: string;
  /** The commit action(s) — a Button, usually variant="live". */
  children: ReactNode;
}) {
  const said =
    status &&
    (status.kind === "ok" ? (
      // Tick (DESIGN.md, Movement): done, said where the work is.
      <Badge tone="ok" role="status" className="saverow__status">
        <Icon name="check" className="tick" />
        {status.message}
      </Badge>
    ) : (
      <FieldError as="span" className="saverow__status">
        {status.message}
      </FieldError>
    ));

  if (floating) {
    return (
      <div className={cx("saverow saverow--float", said && "saverow--said", className)} data-testid="action-footer" role="region" aria-label={label}>
        <div className="saverow__main">
          {aux && <span className="saverow__say">{aux}</span>}
          {auxLine && <span className="saverow__line">{auxLine}</span>}
          {said}
        </div>
        <div className="saverow__acts">{children}</div>
      </div>
    );
  }

  return (
    <div className={cx("saverow", className)} data-testid="action-footer">
      {aux && <span className="saverow__aux flex items-center">{aux}</span>}
      {said}
      {children}
    </div>
  );
}
