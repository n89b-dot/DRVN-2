import Link from "next/link";
import { useId, type ReactNode } from "react";

import { cx } from "@/lib/format";

import { Icon } from "./icons";
import { SectionLabel } from "./section-label";

/**
 * One thing in Settings: its name, what it is set to now in a grey line, and
 * an arrow when a tap opens it. Settings is visited rarely, so every row
 * says its current value and the page is read at a glance.
 *
 * Without `href` the row opens nothing (a handle that can't be changed): no
 * arrow, not a link. `current` marks the one open beside the list at desktop
 * widths; on a phone the list is a page of its own and nothing is marked.
 */
export function SettingRow({
  title,
  value,
  href,
  current = false,
  className,
}: {
  title: ReactNode;
  /** What it is set to now ("On", "Visa •••• 4242"). */
  value?: ReactNode;
  /** Where a tap goes; leave it out for a row that opens nothing. */
  href?: string;
  /** The row open beside the list. */
  current?: boolean;
  /** Layout only: margins. */
  className?: string;
}) {
  const body = (
    <>
      <span className="settingrow__name">{title}</span>
      {value ? <span className="settingrow__value">{value}</span> : null}
    </>
  );
  if (!href) return <div className={cx("settingrow", "is-fixed", className)}>{body}</div>;
  return (
    <Link href={href} className={cx("settingrow", current && "is-on", className)} aria-current={current ? "page" : undefined}>
      {body}
      <Icon name="chevron-right" className="settingrow__arrow" />
    </Link>
  );
}

/** A short group of SettingRows under a small label ("Account", "Selling"). */
export function SettingGroup({ label, children, className }: { label?: ReactNode; children: ReactNode; className?: string }) {
  const id = useId();
  return (
    <section className={cx("settinggroup", className)} aria-labelledby={label ? id : undefined}>
      {label ? (
        <SectionLabel as="h2" id={id}>
          {label}
        </SectionLabel>
      ) : null}
      <div className="settinggroup__rows">{children}</div>
    </section>
  );
}
