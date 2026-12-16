import Link from "next/link";
import type { ComponentPropsWithoutRef, ReactNode } from "react";

import { cx } from "@/lib/format";

/**
 * The canonical action component — the `.btn` recipe as a semantic contract.
 *
 * Tuner (DESIGN.md, "Shape" and "Colour"): anything you press is a pill,
 * 44px tall, in the control type, in sentence case as authored. One black
 * button to a view, the next thing to press; every other button is grey. A
 * press gives to 96% and springs back. Loading is a defined state rather than
 * a per-page improvisation.
 *
 * Variant semantics (DRVN decides when):
 * - `default` — a grey pill; the workhorse.
 * - `live`    — THE action in a view, black. One to a view, never two.
 * - `ghost`   — an outlined pill, beside a filled one or inside the panel.
 * - `destructive` — a grey pill whose words say what ends. Red is never a
 *   button (DESIGN.md: deep red is an error, in words), so it looks like
 *   `default`; the variant keeps the meaning for the code and the docs.
 * - `quiet`   — a pill with no fill until hovered (`.relbtn`), for row-level
 *   release and remove actions inside ledgers and lists.
 * - `quiet-destructive` — the same, for a row-level action that ends or
 *   removes something (delete a draft, withdraw).
 */
export type ButtonVariant = "default" | "live" | "ghost" | "destructive" | "quiet" | "quiet-destructive";

const VARIANT_CLASS: Record<ButtonVariant, string> = {
  default: "btn",
  live: "btn btn--live",
  ghost: "btn btn--ghost",
  destructive: "btn btn--destructive",
  // `!static` because .relbtn positions itself for build-sheet rows; as a
  // standalone action it flows inline.
  quiet: "relbtn !static",
  "quiet-destructive": "relbtn relbtn--danger !static",
};

/** Pure class resolver — exported so the contract is unit-testable. */
export function buttonClass(variant: ButtonVariant = "default", className?: string) {
  return cx(VARIANT_CLASS[variant], className);
}

type ButtonOwnProps = {
  variant?: ButtonVariant;
  /** Defined loading state: disables the control, sets aria-busy, and swaps
   *  the label to `pendingLabel` so async work is always narrated. */
  loading?: boolean;
  /** Label shown while `loading` — "Saving…", "Sending…". Falls back to the
   *  children so a caller can't render a busy button with no explanation. */
  pendingLabel?: ReactNode;
  /** Layout-only escape hatch (widths, margins). Visual identity stays in the
   *  variant — never pass color/radius/typography utilities here. */
  className?: string;
};

export function Button({
  variant = "default",
  loading = false,
  pendingLabel,
  className,
  children,
  disabled,
  type = "button",
  ...rest
}: ButtonOwnProps & ComponentPropsWithoutRef<"button">) {
  return (
    <button
      type={type}
      className={buttonClass(variant, className)}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...rest}
    >
      {loading ? pendingLabel ?? children : children}
    </button>
  );
}

/** The same action contract rendered as a navigation, for CTAs that are
 *  really links (checkout, browse, release). Keeps `<a>` semantics —
 *  middle-click and new-tab keep working. */
export function ButtonLink({
  variant = "default",
  className,
  children,
  ...rest
}: Omit<ButtonOwnProps, "loading" | "pendingLabel"> &
  ComponentPropsWithoutRef<typeof Link>) {
  return (
    <Link className={buttonClass(variant, className)} {...rest}>
      {children}
    </Link>
  );
}
