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
  /** `rows`: a line under the name that says what the choice means (a
   *  grade's meaning), seen before anything is chosen. */
  meaning?: ReactNode;
  /** `tiles`: the category whose shape stands over the name. */
  shape?: string;
  /** `rows`: the photo beside the name (a car's own photo); null draws the
   *  no-photo mark, and leaving it out draws no photo box (a choice that is
   *  not a car). */
  photo?: string | null;
  /** The photo's saved framing, kept in its crop (a car's cover). */
  focal?: { x: number | null; y: number | null } | null;
};

/**
 * One choice from a handful, as a form's field (DESIGN.md: "a choice with a
 * handful of answers is a row of pills, and the chosen one is black").
 * Inside are real radio inputs under one `name`, so the form posts exactly
 * what a select did, arrow keys move the choice, and a screen reader hears
 * a radio group named by its legend (`role="radiogroup"` on the fieldset,
 * which, unlike a plain group, carries `aria-invalid`). Each input covers its whole pill,
 * unseen, so a press anywhere on the pill chooses it. The black piece
 * slides to the chosen one (ChosenPiece).
 *
 * Looks:
 * - `pills` (default): FilterGroup's grey pills, wrapping.
 * - `segmented`: two or three short choices as one grey pill, its halves
 *   equal and as wide as their words, the black piece under the chosen one
 *   (a unit: Miles / Kilometres).
 * - `tiles`: the six category tiles, each shape over its name.
 * - `rows`: one row per choice, a photo beside a name that wraps (a car),
 *   or a name in weight with its meaning under it (a grade).
 *   With `fold`, choices past that many go behind a Disclosure. Which rows
 *   sit outside the fold is fixed when the group first draws (the first
 *   `fold`, and the chosen one if it was further down), so choosing a row
 *   never moves it and the keyboard keeps its place. A row chosen inside
 *   the fold stays there, and the fold's summary names it.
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
  deal = false,
  className,
}: {
  id: string;
  name: string;
  legend: ReactNode;
  /** Adds a quiet "optional" after the legend. */
  optional?: boolean;
  hint?: ReactNode;
  error?: ReactNode;
  look?: "pills" | "segmented" | "tiles" | "rows";
  options: ChoiceOption[];
  /** Controlled: the chosen value. */
  value?: string;
  /** Uncontrolled: the value it starts on. */
  defaultValue?: string;
  onChange?: (value: string) => void;
  disabled?: boolean;
  /** `rows`: how many choices show before the rest fold away. */
  fold?: number;
  /** The words that open the folded choices. When the chosen row is in the
   *  fold, its name follows them. */
  foldSummary?: (hidden: number) => string;
  /** Layout only: margins. */
  /** Unfold (DESIGN.md, Movement): as the group appears, its pills are
   *  dealt out one after another. Give it a `key` that changes with what it
   *  lists (Sell's part types, by category) to deal them again. */
  deal?: boolean;
  className?: string;
}) {
  const own = useId();
  const legendId = `${own}-legend`;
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
        {look === "tiles" && option.shape && <CategoryShape category={option.shape} className="h-8 w-8" />}
        {look === "rows" && option.photo !== undefined && (
          <span className="choice__photo" aria-hidden="true">
            <Media src={option.photo ?? undefined} alt="" className="h-full w-full" sizes="60px" fallback="car" focal={option.focal} />
          </span>
        )}
        {option.meaning != null ? (
          <span className="choice__label">
            <span className="choice__name">{option.label}</span>
            <span className="choice__meaning">{option.meaning}</span>
          </span>
        ) : (
          <span className="choice__label">{option.label}</span>
        )}
      </label>
    );
  };

  // Which rows sit outside the fold, fixed at the first draw: a row that
  // moved between the fold and the list when chosen would be drawn anew,
  // and the keyboard's place would go with it.
  const [outside] = useState(() => {
    const chosenAtStart = options.find((option) => option.value === (value ?? defaultValue ?? ""));
    return new Set(options.slice(0, fold ?? options.length).map((option) => option.value).concat(chosenAtStart ? [chosenAtStart.value] : []));
  });
  const folded = look === "rows" && fold !== undefined && options.length > fold + 1;
  const indexed = options.map((option, index) => ({ option, index }));
  const shown = indexed.filter(({ option }) => !folded || outside.has(option.value));
  const hidden = folded ? indexed.filter(({ option }) => !outside.has(option.value)) : [];
  const chosenFolded = hidden.find(({ index }) => index === chosenIndex)?.option;

  return (
    <fieldset
      role="radiogroup"
      aria-labelledby={legendId}
      aria-describedby={described}
      aria-invalid={error ? true : undefined}
      disabled={disabled}
      className={cx("field choicegroup", error ? "is-invalid" : undefined, className)}
    >
      <legend id={legendId} className="field__label">
        {legend}
        {optional && <span className="field__opt">{" optional"}</span>}
      </legend>
      <div
        className={cx(
          "choicegroup__row",
          look === "segmented" && "choicegroup__row--seg",
          look === "tiles" && "choicegroup__row--tiles",
          look === "rows" && "choicegroup__row--rows",
          deal && "filters--deal",
        )}
      >
        <ChosenPiece />
        {shown.map(({ option, index }) => pill(option, index))}
      </div>
      {hidden.length > 0 && (
        <Disclosure
          summary={
            chosenFolded ? (
              <>
                {foldSummary(hidden.length)}
                <span className="choicegroup__chosen">{" · "}{chosenFolded.label}</span>
              </>
            ) : (
              foldSummary(hidden.length)
            )
          }
          className="choicegroup__more"
        >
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
