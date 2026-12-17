import type { ReactNode } from "react";

import { Rv } from "@/components/livesheet";
import { cx } from "@/lib/format";

import { Icon, type IconName } from "./icons";
import { SectionLabel } from "./section-label";

/**
 * The `.undrawn` empty state — a quiet grey block, with the page's icon on a
 * raised circle when it passes one — previously hand-rolled at ~24 sites.
 * Every empty state in the product speaks through this one component so the
 * grammar can't fork.
 *
 * `icon` names what is missing (Saved passes the bookmark); with none, no
 * mark is drawn. `action` renders after the body — a `ButtonLink`, a
 * `TextLink`, or a short form. `reveal` brings it in with the page's entrance
 * movement.
 */
export function EmptyState({
  icon,
  title,
  children,
  action,
  reveal = false,
  hero = false,
  className,
}: {
  /** What is missing, as an icon. None: no mark. */
  icon?: IconName;
  /** Leave it out where the page's own heading already says it (an empty
   *  cart's "Your cart is empty."). */
  title?: ReactNode;
  /** The page's whole content is this empty state: drawn taller, to hold the page. */
  hero?: boolean;
  /** Body copy — rendered inside the `<p>`. */
  children?: ReactNode;
  action?: ReactNode;
  reveal?: boolean;
  className?: string;
}) {
  const body = (
    <>
      {icon && (
        <span className="undrawn__mark" aria-hidden="true">
          <Icon name={icon} className="h-6 w-6" />
        </span>
      )}
      {title != null && <h3>{title}</h3>}
      {children && <p>{children}</p>}
      {action}
    </>
  );
  const cls = cx("undrawn", hero && "undrawn--hero", className);
  if (reveal) return <Rv className={cls}>{body}</Rv>;
  return <div className={cls}>{body}</div>;
}

/**
 * The panel that holds one action that cannot be undone (delete a car):
 * set apart on the dashed plate, its warning label first, then what it
 * removes, then the action. Keep the action itself a destructive button
 * behind a confirm step.
 */
export function DangerPanel({
  label,
  children,
  action,
  className,
}: {
  /** "Delete this car — irreversible". */
  label: ReactNode;
  /** What the action removes, in a sentence or two. */
  children: ReactNode;
  action: ReactNode;
  className?: string;
}) {
  return (
    <section className={cx("undrawn !place-items-start text-left", className)}>
      <SectionLabel variant="attention">{label}</SectionLabel>
      <p className="!m-0 max-w-[62ch]">{children}</p>
      {action}
    </section>
  );
}
