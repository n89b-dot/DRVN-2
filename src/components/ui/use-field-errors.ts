"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

/**
 * The one way a form says a field is missing or wrong (DESIGN.md,
 * "Validation"): DRVN's own line under the field, in DRVN's words, the same
 * in every browser. The browser's own bubble is never shown.
 *
 * A field keeps `required`, `type`, `minLength`, `pattern`, `min` and `max`,
 * so a screen reader still hears "required" and a phone still shows the
 * right keyboard. The form is `noValidate`, and this hook reads the same
 * rules when the form is sent:
 *
 * - every problem is shown at once, each as its field's `error` (a control
 *   that checks itself with `setCustomValidity` draws its own, on `invalid`);
 * - the page moves to the first one and puts the cursor in it;
 * - a field's line goes when that field is changed.
 *
 * ```tsx
 * const fields = useFieldErrors({ words: { email: { missing: "Enter your email address." } } });
 * <form action={action} {...fields.form}>
 *   <TextField name="email" type="email" required error={fields.errors.email} />
 * ```
 *
 * A form with its own `onSubmit` asks `fields.refuses(event)` first and
 * stops when it answers true.
 */

/** What can be wrong with a field. */
export type FieldProblem = "missing" | "wrong" | "short" | "long" | "low" | "high";

/** A field's sentences: one for "missing", or one for each problem. */
export type FieldWords = string | Partial<Record<FieldProblem, string>>;

export type FieldErrors = Partial<Record<string, string>>;

/** A form's submit event, as much of it as the check needs: every form
 *  element's own event fits (a plain form, a Block or a Deck drawn as one). */
type SentForm = { currentTarget: EventTarget; nativeEvent: Event; preventDefault: () => void };

/** What `useFieldErrors().form` is: the props a form takes to be checked
 *  this way. A component that draws the form for its caller (ConfirmDialog,
 *  MessageComposer) takes it as `validation`. */
export type FieldValidation = {
  noValidate: true;
  onSubmit: (event: SentForm) => void;
  onInput: (event: { target: EventTarget }) => void;
  onChange: (event: { target: EventTarget }) => void;
};

type Control = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

/** One shape for an email everywhere: browsers disagree ("a@b" passes in
 *  some). A name, an at sign, then parts with a dot between them and none
 *  of them empty, so "a@.example.com" and "a@example." are refused here
 *  as the server refuses them. */
const EMAIL = /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/;

/** A password is taken as typed: spaces are characters in it, shown or hidden. */
const isPassword = (control: Control, type: string) => type === "password" || /password/.test(control.getAttribute("autocomplete") ?? "");

const isControl = (element: Element): element is Control =>
  element instanceof HTMLInputElement || element instanceof HTMLSelectElement || element instanceof HTMLTextAreaElement;

const typed = (control: Control) => (control instanceof HTMLInputElement ? control.type : control instanceof HTMLSelectElement ? "select" : "textarea");

/** What is wrong with one control, read from its own rules. */
export function fieldProblem(control: Control): FieldProblem | null {
  if (control.disabled || !control.name) return null;
  const type = typed(control);
  if (type === "hidden" || type === "submit" || type === "button" || type === "file") return null;
  if (type === "checkbox" || type === "radio") {
    return control.required && control.validity.valueMissing ? "missing" : null;
  }
  const value = control.value;
  // Letters in a number field: the browser hands back nothing, and says so.
  if (control.validity.badInput) return "wrong";
  // Spaces alone are nothing: the server trims, so this does too. Not a
  // password, which the server takes exactly as typed.
  if (control.required && (isPassword(control, type) ? value : value.trim()) === "") return "missing";
  if (value === "") return null;
  if (type === "select") return null;
  const text = control as HTMLInputElement | HTMLTextAreaElement;
  if (text.minLength > 0 && value.length < text.minLength) return "short";
  // A browser stops typing at `maxLength`, so only what a person typed past
  // it counts (`tooLong`). A longer value put there any other way goes to
  // the server, which has its own sentence for it.
  if (control.validity.tooLong) return "long";
  if (type === "email" && !EMAIL.test(value.trim())) return "wrong";
  const v = control.validity;
  if (v.rangeUnderflow) return "low";
  if (v.rangeOverflow) return "high";
  if (v.typeMismatch || v.patternMismatch || v.stepMismatch) return type === "email" ? null : "wrong";
  return null;
}

/** DRVN's sentence for a problem, when the form gives the field none of its own. */
export function fieldSentence(control: Control, problem: FieldProblem): string {
  const type = typed(control);
  const text = control as HTMLInputElement;
  switch (problem) {
    case "missing":
      if (type === "checkbox") return "Tick this box to go on.";
      if (type === "radio" || type === "select") return "Choose one.";
      if (type === "email") return "Enter your email address.";
      if (type === "password") return "Enter your password.";
      return "Fill this in.";
    case "short":
      return `Use at least ${text.minLength} characters.`;
    case "long":
      return `Keep it to ${text.maxLength} characters or fewer.`;
    case "low":
      return `Enter ${text.min} or more.`;
    case "high":
      return `Enter ${text.max} or less.`;
    case "wrong":
      if (type === "email") return "That doesn't look like an email address.";
      if (type === "url") return "That doesn't look like a link. Start it with https://";
      if (type === "number") return control.validity.badInput ? "Enter a number." : "Enter a whole number.";
      return "That doesn't look right. Check it and try again.";
  }
}

function sentence(control: Control, problem: FieldProblem, words: FieldWords | undefined): string {
  if (typeof words === "string") return problem === "missing" ? words : fieldSentence(control, problem);
  return words?.[problem] ?? fieldSentence(control, problem);
}

/** Every field of a form that is missing or wrong, by name, in DRVN's words. */
export function readFieldErrors(form: HTMLFormElement, words: Partial<Record<string, FieldWords>> = {}): FieldErrors {
  const found: FieldErrors = {};
  for (const element of Array.from(form.elements)) {
    if (!isControl(element) || element.disabled) continue;
    // A control that checks itself (a year in the car picker) has said what
    // is wrong in DRVN's words. Asking it fires `invalid`, which it draws its
    // own line on; asking never opens the browser's bubble.
    if (element.validity.customError) {
      const key = element.name || element.id;
      if (key && !found[key]) found[key] = element.validationMessage;
      element.checkValidity();
      continue;
    }
    if (found[element.name]) continue;
    const problem = fieldProblem(element);
    if (problem) found[element.name] = sentence(element, problem, words[element.name]);
  }
  return found;
}

/** Where on the page a named field is: its control, or the element a form points it to. */
function placeOf(form: HTMLFormElement, name: string, anchors: Partial<Record<string, string>>): HTMLElement | null {
  const anchor = anchors[name];
  if (anchor) return document.getElementById(anchor);
  for (const element of Array.from(form.elements)) {
    if (isControl(element) && typed(element) !== "hidden" && (element.name === name || (!element.name && element.id === name))) return element;
  }
  return null;
}

/** Scrolls to the first field with a problem, in page order, and focuses it. */
export function moveToFirstError(form: HTMLFormElement, errors: FieldErrors, anchors: Partial<Record<string, string>> = {}) {
  const places = Object.keys(errors)
    .filter((name) => errors[name])
    .map((name) => placeOf(form, name, anchors))
    .filter((place): place is HTMLElement => place !== null)
    .sort((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
  const first = places[0];
  if (!first) return;
  // After the lines are drawn, so the field is where it will stay.
  requestAnimationFrame(() => {
    first.scrollIntoView?.({ block: "center" });
    first.focus({ preventScroll: true });
  });
}

export function useFieldErrors({
  words,
  check,
  anchors,
  readsFields = true,
}: {
  /** DRVN's sentences for a field, by its `name`. Left out, the field gets
   *  the sentence for its kind ("Enter your email address."). */
  words?: Partial<Record<string, FieldWords>>;
  /** Checks the rules on the fields cannot say (one amount above another).
   *  Returns a sentence by field name; it wins over the field's own. */
  check?: (data: FormData, form: HTMLFormElement) => FieldErrors;
  /** The id to move to for a name that is not a control (a set of photos). */
  anchors?: Partial<Record<string, string>>;
  /** False for a form whose `check` is the whole of its rules (the sell
   *  form, which also lists them by name at its top): the fields' own
   *  rules are then not read. */
  readsFields?: boolean;
} = {}) {
  const [errors, setErrors] = useState<FieldErrors>({});
  // The latest of each, so `refuses` keeps one identity across renders.
  const latest = useRef({ words, check, anchors, readsFields });
  useEffect(() => {
    latest.current = { words, check, anchors, readsFields };
  });

  /** Reads the form as it is sent. True when something is missing or wrong:
   *  the send is stopped, every line is shown and the page moves to the first. */
  const refuses = useCallback((event: SentForm): boolean => {
    const form = event.currentTarget as HTMLFormElement;
    const submitter = (event.nativeEvent as Partial<SubmitEvent>).submitter ?? null;
    const { words: w, check: c, anchors: a, readsFields: reads } = latest.current;
    const found = reads ? readFieldErrors(form, w) : {};
    if (c) {
      const more = c(new FormData(form, submitter), form);
      for (const [name, said] of Object.entries(more)) if (said) found[name] = said;
    }
    setErrors(found);
    if (!Object.keys(found).length) return false;
    event.preventDefault();
    moveToFirstError(form, found, a);
    return true;
  }, []);

  /** Takes one field's line away (a control that is not in the form's events). */
  const clear = useCallback((name: string) => {
    setErrors((current) => {
      if (!current[name]) return current;
      const next = { ...current };
      delete next[name];
      return next;
    });
  }, []);

  const form = useMemo((): FieldValidation => {
    const changed = (event: { target: EventTarget }) => {
      const name = (event.target as Partial<Control>).name;
      if (name) clear(name);
    };
    return {
      noValidate: true,
      onSubmit: (event: SentForm) => {
        refuses(event);
      },
      // A tick box and a select say "change"; a text field says "input".
      onInput: changed,
      onChange: changed,
    };
  }, [clear, refuses]);

  return { errors, form, refuses, clear, show: setErrors };
}
