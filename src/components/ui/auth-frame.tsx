import type { ReactNode } from "react";

import { cx } from "@/lib/format";

import { Statement } from "./statement";

/**
 * The frame of the sign-in pages, sign-up, the password reset, the emailed
 * links and onboarding (Tuner 7.2). They are first impressions, so they sit
 * under a page's own bar (`bar`: the front door's signed-out bar, or
 * onboarding's wordmark row), not a card over a dimmed backdrop. The form is
 * one white block. With `aside` (the sign-in pages' "For sale now") the
 * block is on the left and the aside on the right from 1024px; under that,
 * and without an aside, the block is the page, near the top on a phone,
 * where a keyboard is coming.
 *
 * The block is the page's one `<main>`: pages in the frame must not add
 * another.
 */
export function AuthFrame({
  bar,
  aside,
  asideLabel,
  children,
}: {
  /** The page's own bar, drawn above the frame. */
  bar: ReactNode;
  /** Drawn beside the block from 1024px and under it below that. */
  aside?: ReactNode;
  /** The aside's landmark name ("For sale now"). */
  asideLabel?: string;
  children: ReactNode;
}) {
  return (
    <div className="authpage">
      {bar}
      <div className={cx("authframe", aside ? "authframe--side" : undefined)}>
        <main id="main" className="authframe__form">
          {children}
        </main>
        {aside ? (
          <aside className="authframe__side" aria-label={asideLabel}>
            {aside}
          </aside>
        ) : null}
      </div>
    </div>
  );
}

/**
 * The head of a page in the frame: the statement, its words to ink with
 * `<strong>`, and one grey line under it.
 */
export function AuthHead({ title, lede, step }: { title: ReactNode; lede?: ReactNode; step?: ReactNode }) {
  return (
    <div className="authhead">
      {step ? <p className="authhead__step">{step}</p> : null}
      <Statement as="h1" size="m">
        {title}
      </Statement>
      {lede ? <p className="authhead__lede">{lede}</p> : null}
    </div>
  );
}

/** The thin line with "or" between a form and the other way in (Google). */
export function AuthOr() {
  return (
    <p className="authframe__or">or</p>
  );
}
