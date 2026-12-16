import { createElement, type ComponentPropsWithoutRef, type ReactNode } from "react";

import { cx } from "@/lib/format";

/**
 * The small lines under a field or a form: a hint, an error, a success
 * note. The labelled field family draws them for you; reach for these where
 * a control or a form lays itself out. A line that belongs to one control
 * gets an `id`, and the control names it in `aria-describedby`.
 */
type MessageElement = "p" | "span" | "div" | "legend";

type MessageProps = {
  /** The element: a paragraph (default), or a span inside a label or row. */
  as?: MessageElement;
  /** Layout only: margins, display. */
  className?: string;
  children?: ReactNode;
} & Omit<ComponentPropsWithoutRef<"p">, "className" | "children">;

/** What a field or a form wants, said before it is filled in. */
export function FieldHint({ as = "p", className, children, ...rest }: MessageProps) {
  return createElement(as, { ...rest, className: cx("field__hint", className), children });
}

/**
 * What went wrong. It is announced as it appears (`role="alert"`), and it
 * takes no room while it is empty, so a form can keep it mounted and fill
 * it in.
 */
export function FieldError({ as = "p", role = "alert", className, children, ...rest }: MessageProps) {
  return createElement(as, { role, ...rest, className: cx("field__err", className), children });
}

/** That something worked ("Saved", "Looks good"), where saying so means something. */
export function FieldSuccess({ as = "p", className, children, ...rest }: MessageProps) {
  return createElement(as, { ...rest, className: cx("field__ok", className), children });
}

/**
 * The line under a form that says how sending it went. It stays on the page
 * while empty (hidden, taking no room) so a screen reader hears every change
 * to it; an error reads as an error, anything else as a note.
 */
export function FormStatus({
  tone = "error",
  role = "status",
  className,
  children,
  ...rest
}: {
  tone?: "error" | "note";
  className?: string;
  children?: ReactNode;
} & Omit<ComponentPropsWithoutRef<"p">, "className" | "children">) {
  const empty = children === undefined || children === null || children === false || children === "";
  return (
    <p role={role} aria-live="polite" {...rest} className={cx(empty ? "sr-only" : tone === "error" ? "field__err" : "spec-note", className)}>
      {empty ? "" : children}
    </p>
  );
}
