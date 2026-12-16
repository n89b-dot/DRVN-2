import type { ReactNode } from "react";

import { cx } from "@/lib/format";
import { TextLink } from "./text-link";
import { Block } from "./block";
import { FieldError, FieldHint } from "./field-message";

/**
 * Numbered form section — a `.tile` with a mono step numeral (01, 02…) and a
 * heading/hint pair, fields stacked below. Extracted from the Sell form,
 * where every long editing workflow's section head was born.
 */
export function FormSection({
  step,
  title,
  hint,
  className,
  children,
}: {
  /** Zero-padded structural numeral. Omit for unnumbered sections. */
  step?: number;
  title: ReactNode;
  hint?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <Block as="section" className={cx("formsec", className)}>
      <div className="flex items-baseline gap-3">
        {/* Step numerals are structure, not live state — signal red is
            reserved for things happening now. */}
        {step !== undefined && (
          <span className="font-mono text-label tracking-[0.1em] text-dim">
            {String(step).padStart(2, "0")}
          </span>
        )}
        <div>
          <h2 className="text-body font-semibold tracking-[-0.01em]">{title}</h2>
          {hint && <FieldHint className="mt-0.5">{hint}</FieldHint>}
        </div>
      </div>
      {/* The body's gap owns the vertical rhythm — fields inside it drop
          their own bottom margin (`.formsec__body` in globals.css), so no
          caller has to pass `!mb-0` field by field. */}
      <div className="formsec__body">{children}</div>
    </Block>
  );
}

export type ValidationEntry = {
  /** Anchor id of the offending field (no leading #). */
  anchor: string;
  /** Human label for the jump link. */
  label: ReactNode;
  message: ReactNode;
};

/**
 * Submit-blocking error summary — an assertive tile listing every failed
 * field as a jump link. Render it above the form's first section; the field
 * itself still carries its own inline error.
 */
export function ValidationSummary({
  entries,
  title = "Fix these before submitting:",
  className,
}: {
  entries: ValidationEntry[];
  title?: ReactNode;
  className?: string;
}) {
  if (entries.length === 0) return null;
  return (
    <Block className={cx("!mb-0", className)}>
      <FieldError as="div" aria-live="assertive" className="!block">
        <p className="font-semibold">{title}</p>
        <ul className="mt-1 list-disc pl-5 text-label">
          {entries.map((entry) => (
            <li key={entry.anchor}>
              <TextLink href={`#${entry.anchor}`} className="underline">
                {entry.label}
              </TextLink>
              {" — "}
              {entry.message}
            </li>
          ))}
        </ul>
      </FieldError>
    </Block>
  );
}
