"use client";

import { useState } from "react";

import { foldText } from "@/lib/fold-text";
import { cx } from "@/lib/format";

import { SearchField } from "./finder";
import { Icon } from "./icons";
import { Pressable } from "./pressable";

export type Option = {
  /** Unique in the list. */
  value: string;
  label: string;
  /** Known to have nothing behind it: dimmed, reachable, does nothing. */
  unavailable?: boolean;
};

/**
 * A list to pick one from, inside a FilterPopover or a sheet: a round mark
 * and a name on each row, the chosen one filled. For more names than a row of
 * pills can hold (brands, places, a category's part types); for a handful,
 * FilterGroup.
 *
 * A long list scrolls inside itself. `find` puts a field over it that
 * narrows it as you type, whatever the capitals and accents: "ohlins" finds
 * Öhlins.
 */
export function OptionList({
  label,
  options,
  value,
  onChoose,
  find,
}: {
  /** What is being picked, for a screen reader. */
  label: string;
  options: readonly Option[];
  /** The chosen one's `value`. */
  value: string;
  onChoose: (value: string) => void;
  /** The words in a field that narrows the list: "Find a brand". */
  find?: string;
}) {
  const [typed, setTyped] = useState("");
  const wanted = foldText(typed);
  const shown = wanted ? options.filter((option) => foldText(option.label).includes(wanted)) : options;
  return (
    <div className="optlist">
      {find && <SearchField label={find} name="find" placeholder={find} clear="text" onSearch={setTyped} className="optlist__find" />}
      <ul className="optlist__rows" aria-label={label}>
        {shown.map((option) => {
          const chosen = option.value === value;
          return (
            <li key={option.value}>
              <Pressable
                className={cx("optlist__row", chosen && "is-on")}
                aria-pressed={chosen}
                aria-disabled={option.unavailable || undefined}
                onClick={() => {
                  if (!option.unavailable) onChoose(option.value);
                }}
              >
                <span className="optlist__mark" aria-hidden="true">
                  {chosen && <Icon name="check" className="" />}
                </span>
                <span className="optlist__name">{option.label}</span>
              </Pressable>
            </li>
          );
        })}
      </ul>
      {find && shown.length === 0 && <p className="optlist__none" role="status">Nothing called “{typed.trim()}”.</p>}
    </div>
  );
}
