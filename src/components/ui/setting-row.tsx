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
 * arrow, not a link. `current` draws the one open beside the list black at desktop
 * widths; on a phone the list is a page of its own and nothing is marked.
 *
 * `control` puts what the row is set to, or the one thing it can do, at the
 * right in place of the arrow: a grey button, a figure, a state's word after
 * its dot (the staff console's Settings). A row with a control opens nothing.
 */
export function SettingRow({
  title,
  value,
  href,
  current = false,
  control,
  testId,
  className,
}: {
  title: ReactNode;
  /** What it is set to now ("On", "Visa •••• 4242"). */
  value?: ReactNode;
  /** Where a tap goes; leave it out for a row that opens nothing. */
  href?: string;
  /** The row open beside the list. */
  current?: boolean;
  /** At the right, in place of the arrow: a button, a figure or a state. */
  control?: ReactNode;
  /** A test id for the row ("beta-step-jobs"). */
  testId?: string;
  /** Layout only: margins. */
  className?: string;
}) {
  const body = (
    <>
      <span className="settingrow__name">{title}</span>
      {value ? <span className="settingrow__value">{value}</span> : null}
    </>
  );
  if (control)
    return (
      <div className={cx("settingrow", className)} data-testid={testId}>
        {body}
        <div className="settingrow__ctl">{control}</div>
      </div>
    );
  if (!href)
    return (
      <div className={cx("settingrow", "is-fixed", className)} data-testid={testId}>
        {body}
      </div>
    );
  return (
    <Link href={href} className={cx("settingrow", current && "is-on", className)} aria-current={current ? "page" : undefined} data-testid={testId}>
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
