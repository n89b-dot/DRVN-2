import Link from "next/link";
import type { ReactNode } from "react";

import { cx } from "@/lib/format";

export type Crumb = { href: string; label: ReactNode };

/**
 * Where a page sits, as a short line of links above it: "Marketplace /
 * Performance". The earlier links are grey and the last is black, because
 * it is the nearest way back. A single crumb with `back` reads as a way back
 * ("← Back to results") for a page opened from somewhere it should return to.
 */
export function Breadcrumb({
  crumbs,
  label = "Breadcrumb",
  back = false,
  className,
}: {
  crumbs: Crumb[];
  /** The navigation's name for a screen reader. */
  label?: string;
  /** One link, drawn with a back arrow. */
  back?: boolean;
  /** Layout only. */
  className?: string;
}) {
  if (crumbs.length === 0) return null;
  return (
    <nav aria-label={label} className={cx("crumbs", className)}>
      <ol className="crumbs__list">
        {crumbs.map((crumb, index) => (
          <li key={crumb.href} className="crumbs__item">
            {index > 0 ? (
              <span className="crumbs__sep" aria-hidden="true">
                /
              </span>
            ) : null}
            <Link href={crumb.href} className="crumbs__link">
              {back ? <span aria-hidden="true">← </span> : null}
              {crumb.label}
            </Link>
          </li>
        ))}
      </ol>
    </nav>
  );
}
