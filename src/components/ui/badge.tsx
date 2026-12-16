import Link from "next/link";
import type { ComponentPropsWithoutRef, ReactNode } from "react";

import { cx } from "@/lib/format";

import { Icon, type IconName } from "./icons";

/**
 * The one badge system for what a card IS and what state it is IN.
 *
 * - **Kind** (`variant="kind"`) — Build · Update · For sale. A neutral
 *   outline with the segment's icon, identical on every card: the word says
 *   the kind, so kind never spends colour.
 * - **State** (`variant="state"`, the default) — Used · Grade B · Sold ·
 *   Reserved. A tint. `tone` is colour only for a real state: `neutral` for
 *   a plain fact (condition, grade), `ok` for settled good news, `live` for
 *   something happening now, `spent` for over (sold, archived), `muted` for
 *   a count or a note that is not news ("3", "Test mode"), `emphasis` for a
 *   role worth singling out ("console admin").
 *
 * Emits the `.chip` recipe (`.chip--kind` / `.chip--state` + tone), so a
 * context sizes it with a class (`.mcell__kind`) rather
 * than a second recipe.
 */
export type BadgeTone =
  | "neutral"
  | "muted"
  | "emphasis"
  | "ok"
  | "live"
  | "warn"
  | "info"
  | "danger"
  | "spent";

const TONE_CLASS: Record<BadgeTone, string> = {
  neutral: "chip--state",
  muted: "",
  emphasis: "chip--ink",
  ok: "chip--ok",
  live: "chip--live",
  warn: "chip--warn",
  info: "chip--info",
  danger: "chip--danger",
  spent: "chip--spent",
};

export function Badge({
  as: Tag = "span",
  href,
  variant = "state",
  tone = "neutral",
  icon,
  className,
  children,
  ...rest
}: {
  /** The element: a span (default), or a `p` / `li` where the badge is a
   *  line or a list item of its own. */
  as?: "span" | "p" | "li";
  /** The badge opens what it marks ("For sale $120" → the listing). */
  href?: string;
  variant?: "kind" | "state";
  /** State badges only. */
  tone?: BadgeTone;
  icon?: IconName;
  className?: string;
  children: ReactNode;
} & Omit<ComponentPropsWithoutRef<"span">, "className" | "children">) {
  const cls = cx("chip", variant === "kind" ? "chip--kind" : TONE_CLASS[tone] || undefined, className);
  if (href) {
    return (
      <Link href={href} className={cls} {...(rest as Omit<ComponentPropsWithoutRef<"a">, "href">)}>
        {icon && <Icon name={icon} className="chip__ico" />}
        {children}
      </Link>
    );
  }
  return (
    <Tag className={cls} {...rest}>
      {icon && <Icon name={icon} className="chip__ico" />}
      {children}
    </Tag>
  );
}

/** The two kinds a card can be, named and drawn the same way everywhere. */
export type CardKind = "car" | "part";

const KIND: Record<CardKind, { label: string; icon: IconName }> = {
  car: { label: "Build", icon: "garage" },
  part: { label: "For sale", icon: "market" },
};

export function KindBadge({ kind, className }: { kind: CardKind; className?: string }) {
  const { label, icon } = KIND[kind];
  return (
    <Badge variant="kind" icon={icon} className={className}>
      {label}
    </Badge>
  );
}
