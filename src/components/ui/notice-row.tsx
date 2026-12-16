import Link from "next/link";
import type { ReactNode } from "react";

import { cx } from "@/lib/format";

/**
 * One notification: a red dot while it is unread (the same 8px signal dot
 * as an unread conversation, named "unread" for a screen reader), the title
 * with its time on the right, and the detail under the title. The dot sits
 * on the title's first line, however many lines the title takes. Rows are
 * parted by straight hairlines; the list's `last` row has none under it.
 *
 * With `href` the row is the link to what it is about. Without one (a
 * report's outcome) it is plain text. `when` is already said by the caller
 * (`timeSaid` and kin); `at` is the moment itself, for the `<time>`.
 * The link never prefetches: following a notice is what marks it read, and
 * a prefetch must not.
 */
export function NoticeRow({
  title,
  body,
  when,
  at,
  href,
  unread = false,
  last = false,
  className,
}: {
  title: ReactNode;
  body?: ReactNode;
  /** When it came, in words: "2:02 PM", "9 Dec". */
  when?: ReactNode;
  /** The moment, as an ISO string, for `<time dateTime>`. */
  at?: string;
  href?: string;
  unread?: boolean;
  /** The list's last row: no line under it. */
  last?: boolean;
  /** Layout only: margins. */
  className?: string;
}) {
  const inner = (
    <>
      <span className="noticerow__mark">{unread ? <span className="noticerow__dot" role="img" aria-label="unread" /> : null}</span>
      <span className="noticerow__title">{title}</span>
      {when ? (
        <time className="noticerow__when" dateTime={at}>
          {when}
        </time>
      ) : null}
      {body ? <span className="noticerow__body">{body}</span> : null}
    </>
  );
  const cls = cx("noticerow", unread && "is-unread", last && "noticerow--last", className);
  return href ? (
    <Link href={href} prefetch={false} className={cls}>
      {inner}
    </Link>
  ) : (
    <div className={cls}>{inner}</div>
  );
}
