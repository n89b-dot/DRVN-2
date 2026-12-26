"use client";

import { useState, type ReactNode } from "react";

import { cx } from "@/lib/format";
import { SectionLabel } from "./section-label";
import { FieldError, FieldHint } from "./field-message";

/**
 * Labeled control with a live character counter in the label row ("12 of 160").
 * Only for fields with a real server-enforced limit — a counter on an
 * unlimited field is theater.
 *
 * The control is CONTROLLED on purpose: React 19 auto-resets uncontrolled
 * fields when the enclosing `<form action>` completes (success or error
 * return), which would blank the input while a state-held counter kept the
 * old number. Controlled value keeps input and counter in lockstep — and
 * preserves what the user typed across a server-side validation error.
 *
 * The counter is aria-hidden: the limit is already enforced via maxLength,
 * and a live region updating per keystroke would be noise.
 */
export function CountedField({
  id,
  name,
  label,
  max,
  defaultValue = "",
  placeholder,
  required,
  textarea,
  rows = 4,
  autoComplete,
  autoFocus,
  hint,
  error,
  className,
}: {
  id: string;
  name: string;
  label: string;
  max: number;
  defaultValue?: string;
  placeholder?: string;
  required?: boolean;
  textarea?: boolean;
  rows?: number;
  autoComplete?: string;
  autoFocus?: boolean;
  /** Optional `.field__hint` line rendered inside the field block, so callers
   *  don't wrap this component in a second `.field` just to attach one. */
  hint?: string;
  /** What is missing or wrong, under the field (`useFieldErrors`). */
  error?: ReactNode;
  className?: string;
}) {
  const [value, setValue] = useState(defaultValue);

  const shared = {
    id,
    name,
    value,
    placeholder,
    required,
    maxLength: max,
    autoComplete,
    autoFocus,
    "aria-invalid": error ? (true as const) : undefined,
    "aria-describedby": [error && `${id}-err`, hint && `${id}-hint`].filter(Boolean).join(" ") || undefined,
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      setValue(e.target.value),
  };

  return (
    <div className={cx("field !mb-0", error ? "is-invalid" : undefined)}>
      <span className="field__labelrow">
        <SectionLabel as="label" htmlFor={id}>
          {label}
        </SectionLabel>
        <span aria-hidden="true" className="field__count">
          {value.length} of {max}
        </span>
      </span>
      {textarea ? (
        <textarea {...shared} rows={rows} className={cx("ctl", className)} />
      ) : (
        <input {...shared} className={cx("ctl max-w-none", className)} />
      )}
      <FieldError as="span" id={`${id}-err`}>
        {error}
      </FieldError>
      {hint && (
        <FieldHint as="span" id={`${id}-hint`}>
          {hint}
        </FieldHint>
      )}
    </div>
  );
}
