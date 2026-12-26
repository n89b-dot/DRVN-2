"use client";

import { startTransition, useActionState, useState } from "react";
import { unstable_rethrow } from "next/navigation";

import { ConfirmDialog, FieldError, Icon, Menu, ResultNote, TextLink, type MenuItem } from "@/components/ui";

import { deleteListing, setListingStatus, withdrawListing } from "@/app/(product)/sell/actions";

const LOST = "Couldn’t confirm the change. Try again to check the same request.";

/** An action that says it failed, rather than throwing past the page. */
function said<T>(action: (previous: T, data: FormData) => Promise<T>) {
  return async (previous: T, data: FormData): Promise<T> => {
    try {
      return await action(previous, data);
    } catch (error) {
      unstable_rethrow(error);
      return { error: LOST } as T;
    }
  };
}

/**
 * A listing's round More on a seller's own row, on Selling and My listings
 * alike (7.2b): everything a seller can do to it besides the row's one
 * button, each row saying what it does. Edit and See its offers go
 * somewhere; Pause, Relist and Publish happen on the tap; Mark sold,
 * Withdraw and Delete ask first.
 *
 * - Live: Edit, Pause, Mark sold, Withdraw, Delete.
 * - Paused: Edit, Relist, Mark sold, Withdraw, Delete.
 * - Withdrawn: Relist, Delete. Draft: Publish, Delete (its row's button
 *   is Finish listing, which is its editor).
 * - See its offers, in any state, once somebody has made one and none is
 *   waiting (a waiting one is the row's own button).
 * - Delete only while nobody has made an offer (N77): one with offers is
 *   withdrawn instead, its record kept.
 *
 * A reserved, sold or removed listing has nothing else here: its order, or
 * moderation, decides it. With nothing to offer, no More is drawn.
 */
export function ListingMore({
  id,
  title,
  status,
  hasOffers,
  offerWaiting = false,
  version,
}: {
  id: string;
  title: string;
  status: string;
  hasOffers: boolean | null;
  /** A live offer waits on this part: the row's own button answers it, so
   *  the way to its offers is not said here a second time. */
  offerWaiting?: boolean;
  /** The version of the listing this row shows: Publish and Relist make
   *  live that version or nothing (round 9). Null when it couldn't be read. */
  version: string | null;
}) {
  const [asking, setAsking] = useState<"sold" | "withdraw" | "delete" | null>(null);
  const [changed, change, changing] = useActionState(said(setListingStatus), null);
  const [withdrawn, withdraw, withdrawing] = useActionState(said(withdrawListing), null);
  const [deleted, remove, deleting] = useActionState(said(deleteListing), null);

  const setTo = (next: string) => {
    const data = new FormData();
    data.set("id", id);
    data.set("status", next);
    if (next === "active" && version) data.set("expected_updated_at", version);
    startTransition(() => change(data));
  };

  const items: MenuItem[] = [];
  if (status === "active" || status === "paused") items.push({ key: "edit", label: "Edit", hint: "Change its photos, price or words", href: `/listings/${id}/edit` });
  // Offers unread (null): kept as having offers, so the way to them is never lost.
  if (hasOffers !== false && !(offerWaiting && status === "active")) {
    items.push({ key: "offers", label: "See its offers", hint: "Every offer made on this part", href: `/offers?role=received&listing=${id}` });
  }
  if (status === "active") items.push({ key: "pause", label: "Pause", hint: "Hide it from the market, keep everything", onSelect: () => setTo("paused") });
  if (status === "paused" || status === "archived") items.push({ key: "relist", label: "Relist", hint: "Put it back on the market", onSelect: () => setTo("active") });
  if (status === "draft") items.push({ key: "publish", label: "Publish", hint: "Put it on the market as it is", onSelect: () => setTo("active") });
  if (status === "active" || status === "paused") {
    items.push({ key: "sold", label: "Mark sold", hint: "Sold off DRVN — this can't be undone", onSelect: () => setAsking("sold") });
    items.push({ key: "withdraw", label: "Withdraw", hint: "Ends its offers and tells the buyers", onSelect: () => setAsking("withdraw") });
  }
  // Offers unread (null): kept as having offers, so Delete never shows wrongly.
  if (hasOffers === false && (status === "active" || status === "paused" || status === "archived" || status === "draft")) items.push({ key: "delete", label: "Delete", hint: "Only while nobody has made an offer", onSelect: () => setAsking("delete") });

  const close = (open: boolean) => {
    if (!open) setAsking(null);
  };
  const result = withdrawn?.ok ?? changed?.ok;
  const error = changed?.error;

  // Nothing to offer (a reserved or sold part nobody else made an offer on).
  if (!items.length) return null;

  return (
    <>
      <Menu label={`More for ${title}`} opener={<Icon name="more" className="h-5 w-5" />} round form="actions" items={items} className="ml-auto" />
      <ConfirmDialog
        open={asking === "sold"}
        onOpenChange={close}
        title="Mark it sold?"
        consequences={
          <>
            <p className="mt-2">The {title}.</p>
            <ul className="mt-3 grid gap-1 list-disc pl-4 text-label leading-relaxed text-ink-3">
              <li>It shows as sold on your profile and leaves the market</li>
              <li>A sold listing can&apos;t be relisted — to sell another, list it again</li>
              <li>Use this only for a sale made off DRVN</li>
            </ul>
          </>
        }
        confirmLabel="Mark sold"
        cancelLabel="Keep it listed"
        destructive
        formAction={(data) => {
          setAsking(null);
          change(data);
        }}
        hidden={{ id, status: "sold" }}
        pending={changing}
      />
      <ConfirmDialog
        open={asking === "withdraw"}
        onOpenChange={close}
        title="Withdraw this listing?"
        consequences={[
          "Takes it off the market — nothing is deleted, and you can relist it",
          "Every open offer on it ends, and each buyer is told",
          "Offer and message history stays for you and the buyers",
        ]}
        confirmLabel="Withdraw it"
        cancelLabel="Keep it listed"
        destructive
        formAction={(data) => {
          setAsking(null);
          withdraw(data);
        }}
        hidden={{ id }}
        pending={withdrawing}
        error={withdrawn?.error}
      />
      <ConfirmDialog
        open={asking === "delete"}
        onOpenChange={close}
        title="Delete this listing?"
        consequences={[
          "Removes the listing permanently; its photos are then deleted from DRVN's storage",
          "This can't be undone — withdrawing keeps the record instead",
        ]}
        confirmLabel="Delete permanently"
        destructive
        formAction={remove}
        hidden={{ id }}
        pending={deleting}
        error={deleted?.error}
      />
      {result && <ResultNote ok={result} className="basis-full" />}
      {error && (
        <FieldError as="span" aria-live="polite" className="basis-full">
          {error}
          {changed?.needsOnboarding && (
            <>
              {" "}
              <TextLink href="/payouts">Set up payouts →</TextLink>
            </>
          )}
        </FieldError>
      )}
      {!asking && withdrawn?.error && (
        <FieldError as="span" aria-live="polite" className="basis-full">
          {withdrawn.error}
        </FieldError>
      )}
    </>
  );
}
