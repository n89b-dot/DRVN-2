import { useId, type ComponentPropsWithoutRef, type ReactNode } from "react";

import { cx } from "@/lib/format";

import { FieldHint, FieldError, FieldSuccess } from "./field-message";
import { SectionLabel } from "./section-label";

/**
 * The form family — the `.field` / `.ctl` recipes as components, so a page
 * never hand-assembles label + control + hint + error again, and the aria
 * relationships can't be forgotten.
 *
 * Material's text-field anatomy supplies the contract (label, supporting
 * text, error state, prefix, described-by wiring); the rendering is entirely
 * Livesheet: mono microcap labels, 16px mono controls on paper-deep (no iOS
 * zoom), transparent rest border that paints live/ok on state, 10px control
 * radius.
 *
 * Native elements throughout — never div recreations.
 */

type FieldMessages = {
  hint?: ReactNode;
  /** Error text. Presence renders it (role=alert) and paints the control. */
  error?: ReactNode;
  /** Success line, e.g. "Looks good" — only where confirmation means something. */
  ok?: ReactNode;
  /** A live check running against the value ("Checking…", "✓ Available").
   *  Passing the prop (even empty) mounts a stable polite live region, so
   *  screen readers hear each change without the region being re-created. */
  status?: ReactNode;
};

/** The ids of a field's own lines, then any the caller names (`also`): a
 *  caller's `aria-describedby` joins the field's, it never replaces it, so
 *  an error line is always read with its control. */
function describedBy(id: string, { hint, error, ok, status }: FieldMessages, also?: string) {
  return (
    [error && `${id}-err`, ok && `${id}-ok`, hint && `${id}-hint`, status !== undefined && `${id}-status`, also]
      .filter(Boolean)
      .join(" ") || undefined
  );
}

/**
 * Generic labelled field wrapper for any control. TextField/TextArea/Select
 * use it internally; reach for it directly only for controls the family
 * doesn't cover, and wire `aria-describedby`/`aria-invalid` on the control
 * yourself via `fieldDescribedBy`.
 */
export function FormField({
  id,
  label,
  labelEnd,
  optional = false,
  hint,
  error,
  ok,
  status,
  row = false,
  className,
  children,
}: {
  id: string;
  label: ReactNode;
  /** Right-aligned slot in the label row (a counter, an aside). */
  labelEnd?: ReactNode;
  /** Adds a quiet "optional" after the label, on forms where most fields are required. */
  optional?: boolean;
  row?: boolean;
  className?: string;
  children: ReactNode;
} & FieldMessages) {
  const labelNode = (
    <label htmlFor={id} className="field__label">
      {label}
      {optional && <span className="field__opt">{" optional"}</span>}
    </label>
  );

  return (
    <div
      className={cx(
        "field",
        row && "field--row",
        error ? "is-invalid" : undefined,
        !error && ok ? "is-ok" : undefined,
        className
      )}
    >
      {labelEnd ? (
        <span className="field__labelrow">
          {labelNode}
          {labelEnd}
        </span>
      ) : (
        labelNode
      )}
      {children}
      <FieldError as="span" id={`${id}-err`}>
        {error}
      </FieldError>
      {ok && (
        <FieldSuccess as="span" id={`${id}-ok`}>
          {ok}
        </FieldSuccess>
      )}
      {hint && (
        <FieldHint as="span" id={`${id}-hint`}>
          {hint}
        </FieldHint>
      )}
      {status !== undefined && (
        <FieldHint as="span" id={`${id}-status`} role="status" aria-live="polite">
          {status}
        </FieldHint>
      )}
    </div>
  );
}

/**
 * A set of choices under one name: radios, a checklist, a row of answers.
 * The legend names the set; the hint and the error are tied to it, so a
 * screen reader reads them with the set.
 */
export function FieldGroup({
  legend,
  hint,
  error,
  className,
  children,
  ...rest
}: {
  legend: ReactNode;
  /** Said after the choices; read with the set. */
  hint?: ReactNode;
  error?: ReactNode;
  /** Layout only: margins. */
  className?: string;
  children: ReactNode;
} & Omit<ComponentPropsWithoutRef<"fieldset">, "className" | "children">) {
  const id = useId();
  const described = [error && `${id}-err`, hint && `${id}-hint`].filter(Boolean).join(" ") || undefined;
  return (
    <fieldset aria-describedby={described} {...rest} className={cx("field", error ? "is-invalid" : undefined, className)}>
      <SectionLabel as="legend">{legend}</SectionLabel>
      {children}
      {error && (
        <FieldError as="span" id={`${id}-err`}>
          {error}
        </FieldError>
      )}
      {hint && (
        <FieldHint as="span" id={`${id}-hint`}>
          {hint}
        </FieldHint>
      )}
    </fieldset>
  );
}

/** Aria wiring for custom controls rendered inside a bare FormField. */
export const fieldDescribedBy = describedBy;

type SharedFieldProps = {
  id: string;
  label: ReactNode;
  labelEnd?: ReactNode;
  /** Adds a quiet "optional" after the label, on forms where most fields are required. */
  optional?: boolean;
  row?: boolean;
  /** Layout-only classes for the control itself (widths). */
  className?: string;
  /** Classes for the wrapping field block. */
  fieldClassName?: string;
} & FieldMessages;

export function TextField({
  id,
  label,
  labelEnd,
  optional,
  hint,
  error,
  ok,
  status,
  row,
  prefix,
  money = false,
  className,
  fieldClassName,
  required,
  ...rest
}: SharedFieldProps & {
  /** Joined mono prefix ("PN", "$") rendered inside the control plate. */
  prefix?: string;
  /** The one large amount on a form (an asking price, an offer): "$" in the
   *  second tone and the figures at a statement's size. One to a form; a
   *  smaller amount beside it is `prefix="$"`. Either way the field holds
   *  text, so an amount is typed as it is written ("1,250"): read it with
   *  `readCents` (src/lib/money.ts). */
  money?: boolean;
} & Omit<ComponentPropsWithoutRef<"input">, "id" | "prefix">) {
  const mark = money ? "$" : prefix;
  // A money field is never a number input, which cannot hold a comma; it
  // asks a phone for the keypad with a point unless the caller says otherwise.
  const typedMoney = mark === "$" ? ({ inputMode: "decimal", ...rest, type: "text" } as const) : rest;
  const input = (
    <input
      id={id}
      className={cx("ctl", className)}
      aria-invalid={error ? true : undefined}
      required={required}
      {...typedMoney}
      aria-describedby={describedBy(id, { hint, error, ok, status }, rest["aria-describedby"])}
    />
  );

  return (
    <FormField
      id={id}
      label={label}
      labelEnd={labelEnd}
      optional={optional}
      hint={hint}
      error={error}
      ok={ok}
      status={status}
      row={row}
      className={fieldClassName}
    >
      {mark ? (
        <span className={cx("ctl__prefix", money && "ctl__prefix--money")}>
          <span aria-hidden="true">{mark}</span>
          {input}
        </span>
      ) : (
        input
      )}
    </FormField>
  );
}

export function TextArea({
  id,
  label,
  labelEnd,
  optional,
  hint,
  error,
  ok,
  row,
  className,
  fieldClassName,
  required,
  rows = 4,
  ...rest
}: SharedFieldProps & Omit<ComponentPropsWithoutRef<"textarea">, "id">) {
  return (
    <FormField
      id={id}
      label={label}
      labelEnd={labelEnd}
      optional={optional}
      hint={hint}
      error={error}
      ok={ok}
      row={row}
      className={fieldClassName}
    >
      <textarea
        id={id}
        rows={rows}
        className={cx("ctl", className)}
        aria-invalid={error ? true : undefined}
        required={required}
        {...rest}
        aria-describedby={describedBy(id, { hint, error, ok }, rest["aria-describedby"])}
      />
    </FormField>
  );
}

/**
 * Native select in the field contract. Stays a real `<select>` — the compact
 * experience (the platform picker) is better than any recreated menu.
 */
export function Select({
  id,
  label,
  labelEnd,
  optional,
  hint,
  error,
  ok,
  row,
  className,
  fieldClassName,
  required,
  children,
  ...rest
}: SharedFieldProps & Omit<ComponentPropsWithoutRef<"select">, "id">) {
  return (
    <FormField
      id={id}
      label={label}
      labelEnd={labelEnd}
      optional={optional}
      hint={hint}
      error={error}
      ok={ok}
      row={row}
      className={fieldClassName}
    >
      <select
        id={id}
        className={cx("ctl", className)}
        aria-invalid={error ? true : undefined}
        required={required}
        {...rest}
        aria-describedby={describedBy(id, { hint, error, ok }, rest["aria-describedby"])}
      >
        {children}
      </select>
    </FormField>
  );
}

/**
 * Fields side by side: two to a row, one to a row on a phone. Holds
 * TextField, Select and the like; each keeps its own label and hint.
 */
export function FieldRow({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cx("field--row", className)}>{children}</div>;
}

/**
 * Live-accent square checkbox (`.sq`) with its label as one touch target.
 * Give it `error` (with an `id`) when it must be ticked to go on, such as
 * agreeing to a statement: it then sits in a field's place, and the error,
 * when there is one, is tied to it.
 */
export function Checkbox(props: {
  label: ReactNode;
  hint?: ReactNode;
  error?: ReactNode;
  className?: string;
  /** With `error`: layout classes for the field block it then sits in (its margin). */
  fieldClassName?: string;
  /** `pill`: a grey pill row that turns black when on, with a ring at its
   *  right that fills (a filter among pills, the Marketplace's fit). Still
   *  a real checkbox, so its form posts it. */
  look?: "box" | "pill";
} & ComponentPropsWithoutRef<"input">) {
  const { label, hint, error, className, fieldClassName, look = "box", ...rest } = props;
  const errorId = rest.id ? `${rest.id}-err` : undefined;
  if (look === "pill") {
    return (
      <label className={cx("checkpill", className)}>
        <input type="checkbox" className="checkpill__input" {...rest} />
        <span className="checkpill__label">{label}</span>
        <span className="checkpill__dot" aria-hidden="true" />
      </label>
    );
  }
  const box = (
    <label className={cx("flex min-h-10 cursor-pointer items-start gap-2 py-1", className)}>
      <input
        type="checkbox"
        className="sq mt-0.5"
        aria-invalid={error ? true : undefined}
        aria-describedby={error && errorId ? errorId : undefined}
        {...rest}
      />
      <span className="min-w-0">
        <span className="block text-body">{label}</span>
        {hint && <FieldHint as="span" className="block">{hint}</FieldHint>}
      </span>
    </label>
  );
  if (!("error" in props)) return box;
  return (
    <div className={cx("field", error ? "is-invalid" : undefined, fieldClassName)}>
      {box}
      {error && <FieldError id={errorId}>{error}</FieldError>}
    </div>
  );
}

/** Radio in the same square-mark language (the stylesheet rounds it). */
export function Radio({
  label,
  className,
  ...rest
}: {
  label: ReactNode;
  className?: string;
} & ComponentPropsWithoutRef<"input">) {
  return (
    <label className={cx("flex min-h-10 cursor-pointer items-center gap-2 py-1", className)}>
      <input type="radio" className="sq" {...rest} />
      <span className="text-body">{label}</span>
    </label>
  );
}
