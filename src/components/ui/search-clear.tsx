"use client";

import { Icon } from "./icons";

/**
 * The search field's own clear: a quiet cross at the field's end, drawn
 * only while there is text (`.search:has(input:placeholder-shown)` hides
 * it). It empties the field and keeps the focus there. With `submit`, used
 * where the field shows the search in use, it also sends the form, so the
 * search comes off the results as well as out of the field.
 *
 * Part of SearchField and SuggestingSearchField; not used on its own. It
 * finds its field by the plate it sits in, so it needs no ref or state,
 * and the field stays uncontrolled.
 */
export function SearchClear({ submit = false }: { submit?: boolean }) {
  return (
    <button
      type="button"
      className="search__clear"
      aria-label="Clear search"
      onClick={(event) => {
        const input = event.currentTarget.closest(".search")?.querySelector("input");
        if (!input) return;
        // The native setter, then an input event: React and the suggesting
        // field's own store both hear the change as if it were typed.
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(input, "");
        input.dispatchEvent(new Event("input", { bubbles: true }));
        input.focus();
        if (submit) input.form?.requestSubmit();
      }}
    >
      <Icon name="close" className="h-4 w-4" />
    </button>
  );
}
