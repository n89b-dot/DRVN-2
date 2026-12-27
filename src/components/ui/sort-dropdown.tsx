"use client";

import { useRouter } from "next/navigation";
import { useId, useTransition } from "react";

import { PlainSelect } from "./plain-controls";

export type SortOption = {
  value: string;
  label: string;
  /** Where choosing it goes: the list's own address with this order asked for. */
  href: string;
};

/**
 * A list's order: the word "Sort" and a dropdown that goes to the chosen
 * order's address. One control for every list a member sorts (Saved parts,
 * My listings), so sorting looks and works the same on each.
 */
export function SortDropdown({
  value,
  options,
  label = "Sort",
  busyLabel = "Updating the list…",
}: {
  /** The order the list is in now: one of the options' values. */
  value: string;
  options: SortOption[];
  /** The word beside the dropdown, which also names it. */
  label?: string;
  /** Said to a screen reader while the list is being read again. */
  busyLabel?: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const id = useId();
  return (
    <span className="flex items-center gap-2">
      <label htmlFor={id} className="text-label text-ink-3">
        {label}
      </label>
      <PlainSelect
        id={id}
        value={value}
        className="sortsel"
        aria-busy={pending}
        onChange={(event) => {
          const next = options.find((option) => option.value === event.currentTarget.value);
          if (!next || next.value === value) return;
          startTransition(() => router.push(next.href));
        }}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </PlainSelect>
      {pending && (
        <span role="status" className="sr-only">
          {busyLabel}
        </span>
      )}
    </span>
  );
}
