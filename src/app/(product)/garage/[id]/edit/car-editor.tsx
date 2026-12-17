"use client";

import { useCallback, useRef, useState, useTransition, type ComponentProps } from "react";

import { ActionFooter, Button } from "@/components/ui";

import { CarDetailsForm, type DetailsHandle } from "./car-details-form";
import { saveSaid } from "./car-save";
import { ModsEditor, type ModsHandle } from "./mods-editor";
import { useUnsavedGuard } from "./use-unsaved";

/**
 * Manage's details and what's on the car, with one Save changes for both
 * (7.2c, ruling 6), in the floating bar at every width. The details save
 * first, then the lines; each half answers for itself, so a save that went
 * half through says which half and keeps what was typed. Photos save as
 * they change, apart from this.
 */
export function CarEditor({
  details,
  mods,
}: {
  details: Omit<ComponentProps<typeof CarDetailsForm>, "handle" | "onDirty">;
  mods: Omit<ComponentProps<typeof ModsEditor>, "handle" | "onDirty">;
}) {
  const detailsRef = useRef<DetailsHandle>(null);
  const modsRef = useRef<ModsHandle>(null);
  const [detailsDirty, setDetailsDirty] = useState(false);
  const [modsDirty, setModsDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [said, setSaid] = useState<{ kind: "ok" | "error"; message: string } | null>(null);
  const busy = useRef(false);
  // A transition, so a redirect an action already followed (the sign-in
  // redirect when the session has ended) lands in Next's redirect boundary.
  const [, startSave] = useTransition();
  const dirty = detailsDirty || modsDirty;
  useUnsavedGuard(dirty);

  const onDetailsDirty = useCallback((next: boolean) => setDetailsDirty(next), []);
  const onModsDirty = useCallback((next: boolean) => setModsDirty(next), []);

  function save() {
    if (busy.current) return;
    busy.current = true;
    setSaving(true);
    setSaid(null);
    const withDetails = detailsDirty;
    const withLines = modsDirty;
    startSave(async () => {
      try {
        const first = withDetails ? ((await detailsRef.current?.save()) ?? null) : null;
        const second = withLines ? ((await modsRef.current?.save()) ?? null) : null;
        setSaid(saveSaid(first, second));
      } finally {
        busy.current = false;
        setSaving(false);
      }
    });
  }

  return (
    <>
      <CarDetailsForm {...details} handle={detailsRef} onDirty={onDetailsDirty} />
      <ModsEditor {...mods} handle={modsRef} onDirty={onModsDirty} />
      <ActionFooter
        floating
        label="Save this car"
        aux={dirty ? "Unsaved changes" : "Everything is saved"}
        auxLine="Saves the details and what's on it together. Photos save as you go."
        // "Saved." stops being true as soon as something changes again.
        status={said && !(dirty && said.kind === "ok") ? said : null}
      >
        <Button type="button" variant="live" onClick={save} loading={saving} pendingLabel="Saving…">
          Save changes
        </Button>
      </ActionFooter>
    </>
  );
}
