"use client";

import { useEffect } from "react";

/**
 * Keeps a select on its value when its form is reset.
 *
 * React resets a form after its action runs. A select whose value comes
 * from state has no default option of its own, so the reset put it back on
 * its first option while the state still held the choice: the page showed
 * one country and sent another. Marking the chosen option as the default
 * makes the reset land on it.
 */
export function useSelectKeepsValue(id: string, value: string) {
  // After every render, not only when the value changes: the select may have
  // been taken off the page and drawn again since.
  useEffect(() => {
    const select = document.getElementById(id);
    if (!(select instanceof HTMLSelectElement)) return;
    for (const option of select.options) option.defaultSelected = option.value === value;
    // Marking a default can move the selection of a select nobody has
    // touched yet; the value in state is the one that stands.
    select.value = value;
  });
}
