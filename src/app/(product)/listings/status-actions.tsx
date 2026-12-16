"use client";

import { useActionState } from "react";
import { unstable_rethrow } from "next/navigation";

import { setListingStatus } from "@/app/(product)/sell/actions";
import type { ListingStatus } from "@/lib/database.types";
import { Badge, Button, FieldError, HiddenField, TextLink } from "@/components/ui";

/**
 * Publish / pause / archive controls for a listing row.
 *
 * Now a client component so the outcome is SAID (Rev E item 8): the old
 * server-rendered forms called a void action, and a seller without payout
 * onboarding could click Publish and watch nothing happen. A refusal renders
 * inline, and the onboarding gate links straight to /payouts.
 */
export function ListingStatusActions({
  id,
  status,
}: {
  id: string;
  status: ListingStatus;
}) {
  const [state, formAction, pending] = useActionState(async (previous: Parameters<typeof setListingStatus>[0], data: FormData) => {
    try {
      return await setListingStatus(previous, data);
    } catch (error) {
      unstable_rethrow(error);
      return { error: "Couldn’t confirm the change. Try again to check the same request." };
    }
  }, null);

  // Reserved means a checkout is holding it — the seller must not intervene.
  // Sold is terminal; relisting means creating a new listing so order history
  // keeps pointing at what was actually bought. Removed is moderation's.
  if (status === "reserved" || status === "sold" || status === "removed") return null;

  const actions: { label: string; next: ListingStatus; hint: string }[] = [];

  if (status === "draft" || status === "paused" || status === "archived") {
    actions.push({
      label: status === "draft" ? "Publish" : "Relist",
      next: "active",
      hint: "Put this part on the market",
    });
  }
  if (status === "active") {
    actions.push({ label: "Pause", next: "paused", hint: "Hide from the market, keep the sheet" });
  }
  // Sold somewhere else: it shows as sold on the store instead of vanishing.
  if (status === "active" || status === "paused") {
    actions.push({ label: "Mark sold", next: "sold", hint: "Sold off DRVN — shows as sold on your store" });
  }
  if (status !== "archived") {
    actions.push({ label: "Archive", next: "archived", hint: "File it away" });
  }

  return (
    <>
      {actions.map((action) => (
        <form key={action.next + action.label} action={formAction} className="contents">
          <HiddenField name="id" value={id} />
          <HiddenField name="status" value={action.next} />
          <Button variant="quiet" type="submit" title={action.hint} disabled={pending}>
            {action.label}
          </Button>
        </form>
      ))}
      {state?.error && (
        <FieldError as="span" aria-live="polite" className="basis-full">
          {state.error}
          {state.needsOnboarding && (
            <>
              {" "}
              <TextLink href="/payouts">
                Set up payouts →
              </TextLink>
            </>
          )}
        </FieldError>
      )}
      {state?.ok && (
        <Badge tone="ok" role="status" aria-live="polite" className="basis-full">
          {state.ok}
        </Badge>
      )}
    </>
  );
}
