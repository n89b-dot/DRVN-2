import Link from "next/link";
import type { ReactNode } from "react";

import { cx } from "@/lib/format";

export type Crumb = { href: string; label: ReactNode };

/**
 * Where a page sits, as a short line of links above it: "Marketplace /
 * Performance". The earlier links are grey and the last is black, because
 * it is the nearest way back. A single crumb with `back` reads as a way back
 * ("← Back to results") for a page opened from somewhere it should return to.
 * `quiet` keeps every link grey, for a trail set above a title that already
 * says where you are (the Marketplace's part type on a phone). `here` ends
 * the trail with where the reader is, in grey and not a link ("My listings
 * / edit"), when the title below names the thing and not the task.
 */
export function Breadcrumb({
  crumbs,
  label = "Breadcrumb",
  back = false,
  quiet = false,
  here,
  className,
}: {
  crumbs: Crumb[];
  /** The navigation's name for a screen reader. */
  label?: string;
  /** One link, drawn with a back arrow. */
  back?: boolean;
  /** Every link grey: the title under it is where you are. */
  quiet?: boolean;
  /** Where the reader is, after the links: grey, not a link. */
  here?: ReactNode;
  /** Layout only. */
  className?: string;
}) {
  if (crumbs.length === 0) return null;
  return (
    <nav aria-label={label} className={cx("crumbs", quiet && "crumbs--quiet", className)}>
      <ol className="crumbs__list">
        {crumbs.map((crumb, index) => (
          <li key={crumb.href} className="crumbs__item">
            {index > 0 ? (
              <span className="crumbs__sep" aria-hidden="true">
                /
              </span>
            ) : null}
            <Link href={crumb.href} className="crumbs__link">
              {/* A no-break space: a plain one at the end of the arrow's span is
                dropped in the link's flex row. */}
              {back ? <span aria-hidden="true">{"←\u00a0"}</span> : null}
              {crumb.label}
            </Link>
          </li>
        ))}
        {here ? (
          <li className="crumbs__item">
            <span className="crumbs__sep" aria-hidden="true">
              /
            </span>
            <span className="crumbs__here" aria-current="page">
              {here}
            </span>
          </li>
        ) : null}
      </ol>
    </nav>
  );
}
