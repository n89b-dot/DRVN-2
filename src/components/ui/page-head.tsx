import { createElement, type ReactNode } from "react";

import { Rv } from "@/components/livesheet";
import { cx } from "@/lib/format";
import { Readout } from "./readout";
import { SectionLabel } from "./section-label";

/**
 * The `.pagehead` recipe as a contract — mono eyebrow, display h1, optional
 * sub line — previously hand-assembled as `<Rv as="header" className="pagehead">`
 * on 40+ pages. Extra rows (actions, `.pagehead__row`) go in `children`.
 *
 * Headings are visible in server HTML. Opt into reveal only for secondary UI.
 */
export function PageHead({
  eyebrow,
  title,
  mark,
  sub,
  task = false,
  keepSub = false,
  reveal = false,
  titleAs = "h1",
  figure,
  className,
  children,
}: {
  /** Mono microlabel line above the title. */
  eyebrow?: ReactNode;
  /** The page's one h1. Leave it out only when `children` lay the head out
   *  themselves (a title beside actions, a crumb trail with no title). */
  title?: ReactNode;
  /** The word or two that end the title, drawn in the accent and underlined
   *  as the head comes in ("List a *part.*"). */
  mark?: ReactNode;
  /** Dim supporting line under the title. */
  sub?: ReactNode;
  /** A page where the member is mid-job (orders, selling, settings): a
   *  smaller title, so the first real content lands high on a phone. */
  task?: boolean;
  /** Keep the sub line on a phone, where a task head drops it: for a line
   *  that says something the page shows nowhere else. */
  keepSub?: boolean;
  reveal?: boolean;
  /** `p` where the page's h1 is further down: the thing open beside a list
   *  (a Settings pane), so the page still has one h1. */
  titleAs?: "h1" | "p";
  /** One figure beside the head, its unit, and a small label under it
   *  ("6 days · the oldest has waited"): a staff queue's oldest wait. On a
   *  phone it sits under the head. Drawn only for a whole number. */
  figure?: { value: number | null | undefined; unit: ReactNode; label: ReactNode };
  /** Spacing tweaks and a page's own head hook. */
  className?: string;
  children?: ReactNode;
}) {
  const body = (
    <>
      {eyebrow && <SectionLabel>{eyebrow}</SectionLabel>}
      {title !== undefined &&
        createElement(
          titleAs,
          { className: titleAs === "p" ? "pagehead__title" : undefined },
          title,
          mark !== undefined ? (
            <>
              {" "}
              <TitleMark>{mark}</TitleMark>
            </>
          ) : null,
        )}
      {sub && <PageSub keep={keepSub}>{sub}</PageSub>}
      {children}
    </>
  );

  const drawFigure = figure != null && typeof figure.value === "number" && Number.isSafeInteger(figure.value);
  const content = drawFigure ? (
    <>
      <div className="pagehead__text">{body}</div>
      <p className="pagehead__figure">
        <span className="pagehead__figurerow">
          <Readout value={figure.value} size="xl" />
          <span className="pagehead__unit">{figure.unit}</span>
        </span>
        <span className="pagehead__figurelabel">{figure.label}</span>
      </p>
    </>
  ) : (
    body
  );

  const cls = cx("pagehead", task && "pagehead--task", drawFigure && "pagehead--figure", className);
  if (!reveal) {
    return <header className={cls}>{content}</header>;
  }
  return (
    <Rv as="header" className={cls}>
      {content}
    </Rv>
  );
}

/**
 * The dim line under a page's title, for a head that lays itself out (a
 * title beside actions, a line that holds a picture). In a plain head pass
 * PageHead's `sub` instead.
 */
export function PageSub({
  keep = false,
  className,
  children,
}: {
  /** Keep it on a phone under a task head (see PageHead's `keepSub`). */
  keep?: boolean;
  /** Layout only: a row that holds a picture beside the words. */
  className?: string;
  children: ReactNode;
}) {
  return <p className={cx("sub", keep && "sub--keep", className)}>{children}</p>;
}

/**
 * The marked end of a title, for a heading that is not a PageHead (a
 * sign-in card). In a PageHead pass `mark` instead.
 */
export function TitleMark({ children }: { children: ReactNode }) {
  return <span className="live-word">{children}</span>;
}
