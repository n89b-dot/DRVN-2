import type { ComponentPropsWithRef } from "react";

/**
 * The form controls for the places the labelled field family
 * (`TextField`, `Select`, `TextArea`, `Checkbox`, `Radio`) cannot fit: a
 * control inside a row of its own design, a price box beside another, a
 * picker inside a dialog's own layout. Each is the native element with
 * nothing added, so the page keeps its own classes (`ctl`, `sq`). Give each
 * one a name a screen reader can say: an `aria-label`, or an `id` that a
 * `<label htmlFor>` points at, or a `<label>` around it.
 *
 * Reach for the labelled family first; it wires the label, hint and error
 * for you.
 */
export function PlainInput(props: ComponentPropsWithRef<"input">) {
  return <input {...props} />;
}

export function PlainSelect(props: ComponentPropsWithRef<"select">) {
  return <select {...props} />;
}

export function PlainTextArea(props: ComponentPropsWithRef<"textarea">) {
  return <textarea {...props} />;
}

/** A value a form sends that the person never sees or changes. */
export function HiddenField(props: Omit<ComponentPropsWithRef<"input">, "type">) {
  return <input type="hidden" {...props} />;
}
