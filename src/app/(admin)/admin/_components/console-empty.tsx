import { ButtonLink, EmptyState } from "@/components/ui";

/**
 * Console empty state — the `.undrawn` dashed plate the rest of the product
 * uses, sized for a ledger section. Admin empties were previously a bare
 * tile + sentence, breaking the "empty keeps the geometry of full and names
 * the action that fills it" rule. `actionHref` is for filter-clearing or
 * creation; all-clear queue empties (a healthy ops console) pass none.
 */
export function ConsoleEmpty({
  mark = "⌕",
  title,
  body,
  actionHref,
  actionLabel,
  className = "",
}: {
  mark?: string;
  title: string;
  body?: string;
  actionHref?: string;
  actionLabel?: string;
  className?: string;
}) {
  return (
    <EmptyState
      mark={mark}
      title={title}
      className={className || undefined}
      action={
        actionHref &&
        actionLabel && (
          <ButtonLink variant="ghost" href={actionHref}>
            {actionLabel}
          </ButtonLink>
        )
      }
    >
      {body}
    </EmptyState>
  );
}
