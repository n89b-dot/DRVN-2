import type { ReactNode } from "react";

import { Rv } from "@/components/livesheet";
import { cx } from "@/lib/format";

import { Block } from "./block";
import { Icon, type IconName } from "./icons";
import { Note } from "./note";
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
 * The block that holds one action that takes something away (delete a car,
 * take a listing down): a grey block set apart from the page's white ones,
 * its name as a heading, what the action does in a sentence or two, then
 * the action, a white button that opens its confirm. The heading names the
 * section for a screen reader.
 */
export function DangerPanel({
  label,
  children,
  action,
  className,
}: {
  /** "Delete this car". */
  label: string;
  /** What the action does, in a sentence or two. */
  children: ReactNode;
  action: ReactNode;
  /** Layout only. */
  className?: string;
}) {
  return (
    <Block quiet as="section" aria-label={label} className={className}>
      <SectionLabel variant="heading">{label}</SectionLabel>
      <Note>{children}</Note>
      <div className="mt-3">{action}</div>
    </Block>
  );
}
