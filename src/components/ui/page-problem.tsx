import type { ReactNode } from "react";

import { Block } from "./block";
import { PageHead, PageSub } from "./page-head";
import { Statement } from "./statement";

/**
 * A page with nothing to show (Tuner 7.3f): an error or an address with
 * nothing at it. Its small label, a statement that says what happened (the
 * words that carry it in `<strong>`: "This page **didn't load.**"), a line
 * on why, the error's reference for support, and one way on: the page's one
 * black button. `boxed` puts the line, the reference and the button in a
 * white block, for the console, where the head names the page.
 */
export function PageProblem({
  eyebrow,
  statement,
  children,
  reference,
  action,
  boxed = false,
  alert = false,
}: {
  /** The small label above: "Something failed", "404". */
  eyebrow: ReactNode;
  /** What happened, as a statement: the page's one h1. */
  statement: ReactNode;
  /** One line on why, and what usually sorts it. */
  children?: ReactNode;
  /** The error's reference (Next's digest), drawn "Ref …" for support. */
  reference?: string;
  /** The one way on: a Button or ButtonLink, `variant="live"`. Below it, a
   *  search for a not-found page. */
  action?: ReactNode;
  /** The line, reference and button in a white block (the console). */
  boxed?: boolean;
  /** An error: read out as soon as it shows. */
  alert?: boolean;
}) {
  const said = (
    <>
      {children ? (boxed ? <p className="pageproblem__text">{children}</p> : <PageSub keep>{children}</PageSub>) : null}
      {reference ? <p className="pageproblem__ref">Ref {reference}</p> : null}
      {action ? <div className="pageproblem__actions">{action}</div> : null}
    </>
  );
  return (
    <div className="pageproblem" role={alert ? "alert" : undefined}>
      <PageHead eyebrow={eyebrow}>
        <Statement size="l">{statement}</Statement>
        {boxed ? null : said}
      </PageHead>
      {boxed ? <Block className="pageproblem__box">{said}</Block> : null}
    </div>
  );
}
