"use client";

import { useId, type ComponentPropsWithoutRef, type ReactNode } from "react";

import { cx } from "@/lib/format";

import { FieldError, FieldHint } from "./field-message";

/**
 * One setting that is on or off: what it is (and a grey line on what it
 * does) on the left, a switch on the right. The whole row is the label, so
 * a tap anywhere on it flips the switch; the switch is a checkbox with
 * `role="switch"`, so a screen reader says "on" and "off".
 *
 * Saving is the caller's: a switch that saves the moment it moves passes
 * `checked` and `onChange`, puts it back when the save fails, and says why in
 * `error`; one inside a form passes `name` and `defaultChecked` and is saved
 * with the form. `disabled` with a `hint` says why it can't move.
 */
export function SwitchRow({
  label,
  hint,
  error,
  id,
  inline = false,
  className,
  ...input
}: {
  label: ReactNode;
  /** What it does, in a grey line under its name. */
  hint?: ReactNode;
  /** Why the last change didn't stick (the switch is already back). */
  error?: ReactNode;
  /** The switch, then a short name, beside other controls on a row. */
  inline?: boolean;
  /** Layout only: margins. */
  className?: string;
} & Omit<ComponentPropsWithoutRef<"input">, "type" | "role" | "className" | "children">) {
  const own = useId();
  const inputId = id ?? own;
  const hintId = hint ? `${inputId}-hint` : undefined;
  const errorId = error ? `${inputId}-err` : undefined;
  return (
    <div className={cx("switchrow", inline && "switchrow--inline", error ? "is-invalid" : undefined, className)}>
      <label className="switchrow__label" htmlFor={inputId}>
        <span className="switchrow__name">{label}</span>
        {hint && (
          <FieldHint as="span" id={hintId} className="switchrow__hint">
            {hint}
          </FieldHint>
        )}
      </label>
      <input
        type="checkbox"
        role="switch"
        id={inputId}
        className="switch"
        aria-describedby={[hintId, errorId].filter(Boolean).join(" ") || undefined}
        aria-invalid={error ? true : undefined}
        {...input}
      />
      {error && (
        <FieldError id={errorId} className="switchrow__error">
          {error}
        </FieldError>
      )}
    </div>
  );
}
