"use client";

import { useState, type ComponentProps } from "react";
import { useRouter } from "next/navigation";

import { Alert, Button, useUnsavedGuard } from "@/components/ui";

import { SellForm } from "../../../sell/sell-form";

/**
 * The edit form, kept through a reservation (third review, finding 3). While
 * a buyer is paying, the page reads the listing as one that can't be edited
 * and hands `form` as null. An edit already open in this tab stays mounted
 * with what was typed, out of sight, and is drawn again when the listing can
 * be edited. Drawn by the page at one place with one key in both states, so
 * a refresh updates this rather than replacing it.
 */
export function EditListingForm({ form }: { form: ComponentProps<typeof SellForm> | null }) {
  const router = useRouter();
  const [last, setLast] = useState(form);
  const [unsaved, setUnsaved] = useState(false);
  // Leaving with changes not saved asks first, as Edit car does. Nothing
  // changed, or everything saved, and it does not ask.
  useUnsavedGuard(unsaved);
  if (form && form !== last) setLast(form);
  const drawn = form ?? last;
  if (!drawn) return null;

  return (
    <>
      {!form && unsaved && (
        <Alert title="Your unsaved changes are kept" className="mb-6" after={<Button onClick={() => router.refresh()}>Check again</Button>}>
          They come back here if the buyer doesn&apos;t pay. Keep this page open.
        </Alert>
      )}
      <div hidden={!form}>
        <SellForm {...drawn} onUnsaved={setUnsaved} />
      </div>
    </>
  );
}
