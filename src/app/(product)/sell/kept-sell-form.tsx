"use client";

import { useEffect, useRef, useState, type ComponentProps } from "react";

import { Alert, TextLink } from "@/components/ui";

import { pickUpPhotos, type PhotoPickUp } from "./kept-actions";
import {
  agoSaid,
  copyFits,
  freshKey,
  fromCopy,
  hasWork,
  keepCopy,
  keptKey,
  keptNotes,
  makeCopy,
  newestCopy,
  photosLostNote,
  photosUnreadNote,
  readCopy,
  seedFields,
  type KeptCopy,
} from "./kept-copy";
import { SellForm, type GalleryImage, type SellFormInitialValues } from "./sell-form";

type Picked = { values: SellFormInitialValues; notes: string[]; ago: string };

/** Storage can refuse (private windows, a full quota, blocked cookies): the form works without it. */
function stored(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/** Asks the server which kept photos may come back; a failed request is "couldn't tell". */
async function askAbout(photos: GalleryImage[]): Promise<PhotoPickUp> {
  if (!photos.length) return { checked: true, back: {} };
  return pickUpPhotos(photos.map((photo) => photo.url)).catch((): PhotoPickUp => ({ checked: false }));
}

/** The kept photos the server gave back, each with its fresh link. */
function photosBack(photos: GalleryImage[], back: Record<string, string>): GalleryImage[] {
  return photos.flatMap((photo) => (back[photo.url] ? [{ ...photo, url: back[photo.url] }] : []));
}

/**
 * A new listing's form that keeps the member's unfinished work in this
 * browser and picks it up again (Tuner 6.3e; the rules are in kept-copy.ts).
 * `seed` names where the page began ("" for a plain new listing): each
 * starting place has its own copy, and work here never touches another's.
 * While a kept copy is being picked up the form stays disabled, so nothing
 * typed is lost when it is redrawn with the copy.
 */
export function KeptSellForm({ seed, ...props }: ComponentProps<typeof SellForm> & { seed: string }) {
  const { userId, initialValues } = props;
  const ownKey = keptKey(userId, seed);
  // The copy this page works on: its own, or the newest one a plain new listing picked up.
  // null until this form has picked a copy up or written one: it never writes
  // to or removes a copy the member wasn't shown.
  const key = useRef<string | null>(null);
  // Where that copy began, kept with it.
  const keySeed = useRef(seed);
  // Kept photos the server couldn't check: they stay in the copy until it can.
  const unread = useRef<GalleryImage[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [retrying, setRetrying] = useState(false);
  const [morePhotos, setMorePhotos] = useState<GalleryImage[] | undefined>(undefined);
  const [picked, setPicked] = useState<Picked | null>(null);
  const [holding, setHolding] = useState(true);
  // A new value redraws the form from its starting values (the copy, or the page's own).
  const [drawn, setDrawn] = useState(0);
  // A picked-up form opens at the top, where its notice is: after a reload the
  // browser would put the member back mid-form, past "Picked up where you left off".
  const toTop = useRef(false);
  useEffect(() => {
    if (!toTop.current) return;
    toTop.current = false;
    const top = () => window.scrollTo({ top: 0, behavior: "instant" });
    top();
    // The browser puts a reloaded page back where it was as it finishes
    // loading: if that is still to come, go to the top again after it.
    if (document.readyState === "complete") return;
    const afterLoad = () => requestAnimationFrame(top);
    window.addEventListener("load", afterLoad, { once: true });
    return () => window.removeEventListener("load", afterLoad);
  }, [drawn]);

  useEffect(() => {
    let live = true;
    void (async () => {
      const storage = stored();
      let found: { key: string; copy: KeptCopy } | null = null;
      if (storage && seed === "") {
        found = newestCopy(storage, userId, Date.now());
      } else if (storage) {
        const raw = storage.getItem(ownKey);
        const copy = readCopy(raw, Date.now());
        if (raw && !copy) storage.removeItem(ownKey);
        if (copy && copyFits(copy, seed) && hasWork(copy, seedFields(initialValues))) found = { key: ownKey, copy };
      }
      if (!found) {
        setHolding(false);
        return;
      }
      const { copy } = found;
      key.current = found.key;
      keySeed.current = copy.seed;
      const answer = await askAbout(copy.photos);
      if (!live) return;
      const photos = answer.checked ? photosBack(copy.photos, answer.back) : [];
      if (!answer.checked) {
        unread.current = copy.photos;
        setUnreadCount(copy.photos.length);
      }
      setPicked({
        values: fromCopy(copy, photos, initialValues),
        notes: keptNotes(copy, answer.checked ? photos.length : copy.photos.length),
        ago: agoSaid(copy.savedAt, Date.now()),
      });
      toTop.current = true;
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
    if (key.current) stored()?.removeItem(key.current);
    key.current = null;
    keySeed.current = seed;
    unread.current = [];
    setUnreadCount(0);
    setMorePhotos(undefined);
    setPicked(null);
    setDrawn((n) => n + 1);
  }

  async function tryAgain() {
    const asking = unread.current;
    setRetrying(true);
    const answer = await askAbout(asking);
    setRetrying(false);
    if (!answer.checked || unread.current !== asking) return;
    const photos = photosBack(asking, answer.back);
    const lost = photosLostNote(asking.length, photos.length);
    unread.current = [];
    setUnreadCount(0);
    setMorePhotos(photos);
    if (lost) setPicked((was) => was && { ...was, notes: [lost, ...was.notes] });
  }

  const notice = picked && (
    <Alert tone="ok" ico="↺" role="status" title={`Picked up where you left off, ${picked.ago}.`}>
      {picked.notes.map((note) => (
        <span key={note} className="block">
          {note}
        </span>
      ))}
      {unreadCount > 0 && (
        <span className="block">
          {photosUnreadNote(unreadCount)}{" "}
          <TextLink onClick={() => void tryAgain()} disabled={retrying} press>
            {retrying ? "Trying…" : "Try again"}
          </TextLink>
        </span>
      )}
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
      morePhotos={morePhotos}
      keep={{
        onWork: ({ formData, photos, hadFloor }) => {
          const storage = stored();
          if (!storage) return;
          // Photos the server couldn't check stay in the copy, after the form's own.
          const all = [...photos, ...unread.current.filter((photo) => !photos.some((had) => had.url === photo.url))];
          const copy = makeCopy({ formData, photos: all, hadFloor, seed: keySeed.current, now: Date.now() });
          try {
            if (hasWork(copy, seedFields(initialValues))) {
              key.current ??= freshKey(storage, ownKey, Date.now(), seedFields(initialValues));
              keepCopy(storage, userId, key.current, copy);
            } else if (key.current) {
              // Only a copy this form picked up or wrote itself.
              storage.removeItem(key.current);
              key.current = null;
            }
          } catch {
            // Full or refused: the form carries on as it would without a copy.
          }
        },
        onSaved: () => {
          if (key.current) stored()?.removeItem(key.current);
          key.current = null;
        },
      }}
    />
  );
}
