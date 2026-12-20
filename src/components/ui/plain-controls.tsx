import type { ComponentPropsWithRef } from "react";

import { cx } from "@/lib/format";

/**
 * The form controls for the places the labelled field family
 * (`TextField`, `Select`, `TextArea`, `Checkbox`, `Radio`) cannot fit: a
 * control inside a row of its own design, a price box beside another, a
 * picker inside a dialog's own layout. Each draws the field look itself (a
 * checkbox or radio draws the check look), so a page never types it, and
 * changing how a field looks changes every one. `unstyled` leaves the look
 * off for the few that are drawn some other way: a file picker hidden behind
 * a button, a picker inside a composer's own bar.
 *
 * Give each one a name a screen reader can say: an `aria-label`, or an `id`
 * that a `<label htmlFor>` points at, or a `<label>` around it. Tie its hint
 * or error to it with `aria-describedby`.
 *
 * Reach for the labelled family first; it wires the label, hint and error
 * for you.
 */
type LookProps = {
  /** Leave the field look off: the control is drawn some other way. */
  unstyled?: boolean;
};

/** Input types that have no field look to draw. */
const NO_LOOK = new Set(["file", "hidden", "range", "color", "image", "submit", "reset", "button"]);

/** The class a control of this kind draws with. Exported for the tests. */
export function controlLook(type: string | undefined, unstyled = false) {
  if (unstyled || (type && NO_LOOK.has(type))) return undefined;
  return type === "checkbox" || type === "radio" ? "sq" : "ctl";
}

export function PlainInput({ unstyled = false, className, ...props }: LookProps & ComponentPropsWithRef<"input">) {
  return <input {...props} className={cx(controlLook(props.type, unstyled), className) || undefined} />;
}

export function PlainSelect({ unstyled = false, className, ...props }: LookProps & ComponentPropsWithRef<"select">) {
  return <select {...props} className={cx(!unstyled && "ctl", className) || undefined} />;
}

export function PlainTextArea({ unstyled = false, className, ...props }: LookProps & ComponentPropsWithRef<"textarea">) {
  return <textarea {...props} className={cx(!unstyled && "ctl", className) || undefined} />;
}

/** A value a form sends that the person never sees or changes. */
export function HiddenField(props: Omit<ComponentPropsWithRef<"input">, "type">) {
  return <input type="hidden" {...props} />;
}
