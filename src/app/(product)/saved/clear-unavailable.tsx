"use client";

import { useActionState } from "react";

import { FieldError, FieldHint, TextLink } from "@/components/ui";

import { clearUnavailableSaves, type ClearState } from "./actions";

/**
 * One line under the parts for saves of parts nobody can see any more:
 * "2 saved parts are no longer for sale. Clear them". Not a list of rows
 * that each say nothing.
 */
export function ClearUnavailable({ count }: { count: number }) {
  const [state, clear, pending] = useActionState<ClearState>(clearUnavailableSaves, null);
  if (state?.cleared && !state.error) return null;
  return (
    <form action={clear} className="mt-3 px-1">
      <FieldHint as="p" className="!m-0">
        {count} saved part{count === 1 ? " is" : "s are"} no longer for sale.{" "}
        <TextLink type="submit" tone="inline" disabled={pending}>
          {pending ? "Clearing…" : "Clear them"}
        </TextLink>
      </FieldHint>
      {state?.error && (
        <FieldError aria-live="polite" className="mt-1">
          {state.error}
        </FieldError>
      )}
    </form>
  );
}
