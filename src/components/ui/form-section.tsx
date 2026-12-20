import type { ReactNode } from "react";

import { cx } from "@/lib/format";
import { TextLink } from "./text-link";
import { Block } from "./block";
import { FieldError, FieldHint } from "./field-message";

/**
 * Numbered form section: a white block, its number and name at a section
 * heading's size, an optional grey hint, then its fields. The number's
 * leading zero is grey ("01"), so the digit that counts reads first. With
 * `id`, the section is a place a FormSectionNav can jump to, and it stops
 * clear of the sticky band and top bar when it is jumped to.
 */
export function FormSection({
  id,
  step,
  title,
  hint,
  className,
  children,
}: {
  /** The section's anchor, for FormSectionNav's jump links. */
  id?: string;
  /** Its place in the form, drawn as two figures. Omit for an unnumbered section. */
  step?: number;
  title: ReactNode;
  hint?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  const figures = step === undefined ? null : String(step).padStart(2, "0");
  const headingId = id ? `${id}-h` : undefined;
  return (
    <Block as="section" id={id} aria-labelledby={headingId} className={cx("formsec", className)}>
      <div className="formsec__head">
        <h2 id={headingId} className="formsec__title">
          {/* The number is the section's place, not its name: read for the
              eye, left out of the heading a screen reader announces. */}
          {figures && (
            <span className="formsec__n" aria-hidden="true">
              {figures.startsWith("0") ? (
                <>
                  <span className="formsec__zero">0</span>
                  {figures.slice(1)}
                </>
              ) : (
                figures
              )}
            </span>
          )}
          {title}
        </h2>
        {hint && <FieldHint className="!mt-0">{hint}</FieldHint>}
      </div>
      {/* The body's gap owns the vertical rhythm — fields inside it drop
          their own bottom margin (`.formsec__body`), so no caller has to
          pass `!mb-0` field by field. */}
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
