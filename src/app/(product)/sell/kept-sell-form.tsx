"use client";

import { useEffect, useState, type ComponentProps } from "react";

import { Alert, TextLink } from "@/components/ui";

import { pickUpPhotos } from "./kept-actions";
import {
  agoSaid,
  copyFits,
  fromCopy,
  hasWork,
  keptKey,
  keptNotes,
  makeCopy,
  readCopy,
  seedFields,
} from "./kept-copy";
import { SellForm, type SellFormInitialValues } from "./sell-form";

type Picked = { values: SellFormInitialValues; notes: string[]; ago: string };

/** Storage can refuse (private windows, a full quota, blocked cookies): the form works without it. */
function stored(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/**
 * A new listing's form that keeps the member's unfinished work in this
 * browser and picks it up again (Tuner 6.3e; the rules are in kept-copy.ts).
 * `seed` names where the page began ("" for a plain new listing). While a
 * kept copy is being picked up the form stays disabled, so nothing typed is
 * lost when it is redrawn with the copy.
 */
export function KeptSellForm({ seed, ...props }: ComponentProps<typeof SellForm> & { seed: string }) {
  const { userId, initialValues } = props;
  const key = keptKey(userId);
  const [picked, setPicked] = useState<Picked | null>(null);
  const [holding, setHolding] = useState(true);
  // A new value redraws the form from its starting values (the copy, or the page's own).
  const [drawn, setDrawn] = useState(0);

  useEffect(() => {
    let live = true;
    void (async () => {
      const storage = stored();
      const raw = storage?.getItem(key) ?? null;
      const copy = readCopy(raw, Date.now());
      if (raw && !copy) storage?.removeItem(key);
      if (!copy || !copyFits(copy, seed) || !hasWork(copy, seedFields(initialValues))) {
        setHolding(false);
        return;
      }
      const back = copy.photos.length ? await pickUpPhotos(copy.photos.map((photo) => photo.url)).catch(() => ({})) : {};
      if (!live) return;
      const photos = copy.photos.flatMap((photo) => {
        const url = (back as Record<string, string>)[photo.url];
        return url ? [{ ...photo, url }] : [];
      });
      setPicked({ values: fromCopy(copy, photos, initialValues), notes: keptNotes(copy, photos.length), ago: agoSaid(copy.savedAt, Date.now()) });
      setDrawn((n) => n + 1);
      setHolding(false);
    })();
    return () => {
      live = false;
    };
    // Picked up once, when the page opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function startAgain() {
    stored()?.removeItem(key);
    setPicked(null);
    setDrawn((n) => n + 1);
  }

  const notice = picked && (
    <Alert tone="ok" ico="↺" role="status" title={`Picked up where you left off, ${picked.ago}.`}>
      {picked.notes.map((note) => (
        <span key={note} className="block">
          {note}
        </span>
      ))}
      <TextLink onClick={startAgain} press>
        Start again
      </TextLink>
    </Alert>
  );

  return (
    <SellForm
      key={drawn}
      {...props}
      initialValues={picked?.values ?? initialValues}
      holding={holding}
      notice={notice}
      keep={{
        onWork: ({ formData, photos, hadFloor }) => {
          const storage = stored();
          if (!storage) return;
          const copy = makeCopy({ formData, photos, hadFloor, seed, now: Date.now() });
          try {
            if (hasWork(copy, seedFields(initialValues))) storage.setItem(key, JSON.stringify(copy));
            else storage.removeItem(key);
          } catch {
            // Full or refused: the form carries on as it would without a copy.
          }
        },
        onSaved: () => stored()?.removeItem(key),
      }}
    />
  );
}
