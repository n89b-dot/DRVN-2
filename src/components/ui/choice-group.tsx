"use client";

import { useId, useState, type ReactNode } from "react";

import { cx } from "@/lib/format";
import { CategoryShape } from "./category-shape";
import { ChosenPiece } from "./chosen-piece";
import { FieldError, FieldHint } from "./field-message";
import { Media } from "./primitives";
import { Disclosure } from "./text-link";

export type ChoiceOption = {
  /** What the form posts for this choice. "" is a real choice ("Not graded"). */
  value: string;
  label: ReactNode;
  /** `tiles`: the category whose shape stands over the name. */
  shape?: string;
  /** `rows`: the photo beside the name (a car's own photo); null draws the
   *  no-photo mark, and leaving it out draws no photo box (a choice that is
   *  not a car). */
  photo?: string | null;
};

/**
 * One choice from a handful, as a form's field (DESIGN.md: "a choice with a
 * handful of answers is a row of pills, and the chosen one is black").
 * Inside are real radio inputs under one `name`, so the form posts exactly
 * what a select did, arrow keys move the choice, and a screen reader hears
 * a radio group named by its legend. Each input covers its whole pill,
 * unseen, so a press anywhere on the pill chooses it. The black piece
 * slides to the chosen one (ChosenPiece).
 *
 * Looks:
 * - `pills` (default): FilterGroup's grey pills, wrapping.
 * - `tiles`: the six category tiles, each shape over its name, three across.
 * - `rows`: one row per choice, a photo beside a name that wraps (a car).
 *   With `fold`, choices past that many go behind a Disclosure; the chosen
 *   one always stays in view.
 *
 * When none of the choices is chosen, it posts `name=""`, as a select on
 * "Choose…" does, so a form moved from selects to choices sends the same.
 * `id` is on the first choice (or the chosen one), so a jump link from an
 * error summary lands on a focusable control.
 *
 * It holds a form's value. A row of filters that change the address is
 * FilterGroup.
 */
export function ChoiceGroup({
  id,
  name,
  legend,
  optional = false,
  hint,
  error,
  look = "pills",
  options,
  value,
  defaultValue,
  onChange,
  disabled = false,
  fold,
  foldSummary = (hidden: number) => `${hidden} more`,
  className,
}: {
  id: string;
  name: string;
  legend: ReactNode;
  /** Adds a quiet "optional" after the legend. */
  optional?: boolean;
  hint?: ReactNode;
  error?: ReactNode;
  look?: "pills" | "tiles" | "rows";
  options: ChoiceOption[];
  /** Controlled: the chosen value. */
  value?: string;
  /** Uncontrolled: the value it starts on. */
  defaultValue?: string;
  onChange?: (value: string) => void;
  disabled?: boolean;
  /** `rows`: how many choices show before the rest fold away. */
  fold?: number;
  /** The words that open the folded choices. */
  foldSummary?: (hidden: number) => string;
  /** Layout only: margins. */
  className?: string;
}) {
  const own = useId();
  const [inner, setInner] = useState(defaultValue ?? "");
  const current = value ?? inner;
  const chosenIndex = options.findIndex((option) => option.value === current);
  const idIndex = chosenIndex >= 0 ? chosenIndex : 0;
  const described = [error && `${own}-err`, hint && `${own}-hint`].filter(Boolean).join(" ") || undefined;

  const choose = (next: string) => {
    if (value === undefined) setInner(next);
    onChange?.(next);
  };

  const pill = (option: ChoiceOption, index: number) => {
    const on = index === chosenIndex;
    return (
      <label
        key={option.value || `none-${index}`}
        className={cx("fbtn choice", look === "tiles" && "fbtn--tile", look === "rows" && "choice--row", on && "is-on")}
      >
        <input
          type="radio"
          className="choice__input"
          id={index === idIndex ? id : undefined}
          name={name}
          value={option.value}
          checked={on}
          disabled={disabled}
          onChange={() => choose(option.value)}
        />
        {look === "tiles" && option.shape && <CategoryShape category={option.shape} />}
        {look === "rows" && option.photo !== undefined && (
          <span className="choice__photo" aria-hidden="true">
            <Media src={option.photo ?? undefined} alt="" className="h-full w-full" sizes="60px" fallback="car" />
          </span>
        )}
        <span className="choice__label">{option.label}</span>
      </label>
    );
  };

  const folded = look === "rows" && fold !== undefined && options.length > fold + 1;
  const shown = options.map((option, index) => ({ option, index })).filter(({ index }) => !folded || index < fold! || index === chosenIndex);
  const hidden = folded ? options.map((option, index) => ({ option, index })).filter(({ index }) => index >= fold! && index !== chosenIndex) : [];

  return (
    <fieldset
      aria-describedby={described}
      aria-invalid={error ? true : undefined}
      disabled={disabled}
      className={cx("field choicegroup", error ? "is-invalid" : undefined, className)}
    >
      <legend className="field__label">
        {legend}
        {optional && <span className="field__opt">{" optional"}</span>}
      </legend>
      <div className={cx("choicegroup__row", look === "tiles" && "choicegroup__row--tiles", look === "rows" && "choicegroup__row--rows")}>
        <ChosenPiece />
        {shown.map(({ option, index }) => pill(option, index))}
      </div>
      {hidden.length > 0 && (
        <Disclosure summary={foldSummary(hidden.length)} className="choicegroup__more">
          <div className="choicegroup__row choicegroup__row--rows">
            <ChosenPiece />
            {hidden.map(({ option, index }) => pill(option, index))}
          </div>
        </Disclosure>
      )}
      {/* Nothing chosen: post the empty value a select on "Choose…" posts. */}
      {chosenIndex < 0 && <input type="hidden" name={name} value="" />}
      {error && (
        <FieldError as="span" id={`${own}-err`}>
          {error}
        </FieldError>
      )}
      {hint && (
        <FieldHint as="span" id={`${own}-hint`}>
          {hint}
        </FieldHint>
      )}
    </fieldset>
  );
}
