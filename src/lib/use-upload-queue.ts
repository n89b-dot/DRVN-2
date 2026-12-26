"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { uploadImages, type UploadImagesResult } from "@/lib/media-upload";
import { deleteStagedIfUnconsumed } from "@/lib/media-staging";

/**
 * The upload queue (brief §S1): immediate local previews, per-image status,
 * partial-failure handling, retry, and continued editing while uploads run —
 * over the untouched uploadImages → staged-ledger → GC lifecycle. Three
 * files upload concurrently; byte-level percentages are deliberately not
 * simulated (files are small after §S4 normalization) — an honest
 * queued → uploading → done/failed ladder instead of a fake progress bar.
 *
 * Lifecycle (R2-10). A job always gives its slot back and pumps the next
 * entry, however it ends: a rejected upload becomes a retryable failure on
 * that one item, and a consumer callback that throws fails that item rather
 * than freezing the queue. Every job carries the generation it started in;
 * unmounting, or changing the target (bucket, pathPrefix, or `target`),
 * starts a new generation, and a completion from an older one is ignored —
 * a late file never lands in a different editor. Its staged object is left
 * to the staging ledger's GC sweep; the queue never deletes on its own.
 *
 * Every uploader draws from this queue: the sell form, a car's gallery and
 * dispute evidence. A consumer that saves each photo as it lands (the
 * gallery) answers from `onUploaded` with a promise: the photo stays
 * "uploading" until it is saved, and a refusal is that photo's own failure.
 * A photo that is up but was not taken is held, so Retry hands the same
 * upload over again instead of sending the bytes twice.
 */

export type QueuedUpload = {
  id: string;
  /** Object URL for the instant local preview. Revoked on removal. */
  previewUrl: string;
  name: string;
  status: "queued" | "uploading" | "done" | "failed";
  /** Public URL once uploaded. */
  url?: string;
  error?: string;
  retryable?: boolean;
  file: File;
  /** Up, but the consumer did not take it: Retry hands this over again. */
  held?: HeldUpload;
};

type HeldUpload = { url: string; path: string; width?: number; height?: number };

/** One photo the moment it is up: where it is, and its size when known. */
export type UploadedPhoto = HeldUpload & { id: string };

/** A consumer's "no" to a photo that is up: said on that photo, with Retry unless told otherwise. */
export type UploadRefusal = { error: string; retryable?: boolean };

const CONCURRENCY = 3;

export function useUploadQueue({
  bucket,
  pathPrefix,
  maxBytes,
  normalize = true,
  target,
  inOrder = false,
  onUploaded,
}: {
  bucket: string;
  pathPrefix: string;
  maxBytes?: number;
  /** Public photography normalization (§S4). Never pass true for evidence. */
  normalize?: boolean;
  /** What uploads attach to (an editor, a draft), when bucket + pathPrefix
   *  don't already say. Changing it discards the queue and ignores any
   *  upload still in flight for the old one. */
  target?: string;
  /** Send one photo at a time, so `onUploaded` fires in the order the
   *  photos were chosen. For a caller that saves each photo as it lands and
   *  whose order means something (a car's gallery: the first is the cover).
   *  Slower for a large batch; every photo still shows at once. */
  inOrder?: boolean;
  /** Fires once per file the moment its public URL exists. Throwing fails
   *  that item (retryable); it never stops the queue. A promise keeps the
   *  photo "uploading" until it settles, and answering with an error fails
   *  that photo with those words. */
  onUploaded?: (item: UploadedPhoto) => void | UploadRefusal | Promise<void | UploadRefusal>;
}) {
  const [items, setItems] = useState<QueuedUpload[]>([]);
  // The queue's source of truth, updated synchronously. Uploads are side
  // effects, so they must never start inside a setState updater: React may
  // run an updater more than once (Strict Mode, or re-applying queued
  // updates), and each run started another upload of the same file — one
  // chosen photo became 3–5 gallery rows. Every change goes through
  // `update`, which runs its function exactly once and then renders.
  const queueRef = useRef<QueuedUpload[]>([]);
  const update = useCallback((change: (current: QueuedUpload[]) => QueuedUpload[]) => {
    queueRef.current = change(queueRef.current);
    setItems(queueRef.current);
  }, []);
  const active = useRef(0);
  // Bumped on unmount and on a target change. A job only reports — and
  // only gives back a slot — while its generation is still current.
  const generation = useRef(0);
  // Whether the mount effect is in place, answers that came while it
  // wasn't, and whether an unmount fenced the jobs (see the mount effect).
  const mounted = useRef(false);
  const parked = useRef<(() => void)[]>([]);
  const fenced = useRef(false);
  const onUploadedRef = useRef(onUploaded);
  const pumpRef = useRef<() => void>(() => {});
  useEffect(() => {
    onUploadedRef.current = onUploaded;
  }, [onUploaded]);

  /** One finished upload → its item's final state, and the consumer told. */
  const settle = useCallback(
    async (id: string, { uploaded, failed }: UploadImagesResult, startedIn: number) => {
      // Removed while uploading: nothing to report.
      if (!queueRef.current.some((entry) => entry.id === id)) return;
      let next: Partial<QueuedUpload>;
      if (uploaded[0]) {
        const held: HeldUpload = { url: uploaded[0].url, path: uploaded[0].path, width: uploaded[0].width, height: uploaded[0].height };
        next = { status: "done", url: held.url, held: undefined, error: undefined };
        try {
          const answer = onUploadedRef.current?.({ id, ...held });
          // Only a promise is waited for: an editor that takes the photo at
          // once has it marked done in the same turn.
          const refusal = answer instanceof Promise ? await answer : answer;
          if (refusal?.error) {
            next = { status: "failed", url: undefined, held, error: refusal.error, retryable: refusal.retryable ?? true };
          }
        } catch (error) {
          // The file is up but the editor didn't take it. Fail the item so
          // the person sees it and can retry with the same upload.
          console.error("[upload-queue] onUploaded threw", error);
          next = { status: "failed", url: undefined, held, error: "Couldn't add this photo — try again.", retryable: true };
        }
        // The target changed, or the page was left, while the consumer was
        // taking it: the queue this photo belonged to is gone.
        if (startedIn !== generation.current) return;
      } else {
        const failure = failed[0];
        next = { status: "failed", error: failure?.reason ?? "Upload failed.", retryable: failure?.retryable ?? true };
      }
      update((state) => state.map((entry) => (entry.id === id ? { ...entry, ...next } : entry)));
    },
    [update],
  );

  const pump = useCallback(() => {
    const startIds: string[] = [];
    let slots = (inOrder ? 1 : CONCURRENCY) - active.current;
    update((current) =>
      current.map((item) => {
        if (slots > 0 && item.status === "queued") {
          slots -= 1;
          startIds.push(item.id);
          return { ...item, status: "uploading" as const };
        }
        return item;
      }),
    );
    active.current += startIds.length;

    const run = async (id: string, file: File, held: HeldUpload | undefined, startedIn: number) => {
      let result: UploadImagesResult;
      if (held) {
        // Already up: only the consumer is asked again.
        result = { uploaded: [{ ...held, file }], failed: [] };
      } else {
        try {
          result = await uploadImages({ files: [file], bucket, pathPrefix, maxBytes, normalize });
        } catch (error) {
          result = {
            uploaded: [],
            failed: [{ file, reason: error instanceof Error && error.message ? error.message : "Upload failed.", retryable: true }],
          };
        }
      }
      const finish = async () => {
        // A newer generation already released every slot this one held.
        if (startedIn !== generation.current) return;
        try {
          await settle(id, result, startedIn);
        } finally {
          // Still this generation: a newer one released the slot itself.
          if (startedIn === generation.current) {
            active.current -= 1;
            pumpRef.current();
          }
        }
      };
      // Between an effect's clean-up and its next run (see the mount
      // effect below) the answer waits, and is delivered on the next run.
      if (mounted.current) void finish();
      else parked.current.push(() => void finish());
    };

    for (const id of startIds) {
      const item = queueRef.current.find((entry) => entry.id === id)!;
      void run(id, item.file, item.held, generation.current);
    }
  }, [bucket, pathPrefix, maxBytes, normalize, inOrder, update, settle]);
  useEffect(() => {
    pumpRef.current = pump;
  }, [pump]);

  // A new target is a new queue. What was in flight for the old one is
  // fenced, not delivered; done items already reached their consumer.
  const targetKey = `${bucket}\u0000${pathPrefix}\u0000${target ?? ""}`;
  const lastTarget = useRef(targetKey);
  useEffect(() => {
    if (lastTarget.current === targetKey) return;
    lastTarget.current = targetKey;
    generation.current += 1;
    active.current = 0;
    for (const item of queueRef.current) URL.revokeObjectURL(item.previewUrl);
    update(() => []);
  }, [targetKey, update]);

  const addFiles = useCallback(
    (files: Iterable<File>) => {
      const fresh: QueuedUpload[] = Array.from(files).map((file) => ({
        id: crypto.randomUUID(),
        previewUrl: URL.createObjectURL(file),
        name: file.name,
        status: "queued",
        file,
      }));
      if (!fresh.length) return;
      update((current) => [...current, ...fresh]);
      pump();
    },
    [pump, update],
  );

  const retry = useCallback(
    (id: string) => {
      update((current) =>
        current.map((item) =>
          item.id === id && item.status === "failed" ? { ...item, status: "queued", error: undefined } : item,
        ),
      );
      pump();
    },
    [pump, update],
  );

  const remove = useCallback(
    (id: string) => {
      const item = queueRef.current.find((entry) => entry.id === id);
      if (item) {
        URL.revokeObjectURL(item.previewUrl);
        const staged = item.url ?? item.held?.url;
        if (staged) void deleteStagedIfUnconsumed(staged).catch(() => {});
      }
      update((current) => current.filter((entry) => entry.id !== id));
    },
    [update],
  );

  /** Drop finished entries from the queue view (previews revoked). */
  const clearDone = useCallback(() => {
    for (const item of queueRef.current) if (item.status === "done") URL.revokeObjectURL(item.previewUrl);
    update((current) => current.filter((item) => item.status !== "done"));
  }, [update]);

  // React may clean up this effect and run it again at once with the
  // queue's state kept (Strict Mode on mount, Fast Refresh in development):
  // that is not an unmount, and the uploads in flight carry on. Only when no
  // run follows the clean-up is it one: then every job in flight is fenced
  // and the previews revoked. Before, the clean-up fenced at once and the
  // run after it marked every photo still uploading "Upload interrupted",
  // though the server had taken it (walk-through 9: the first photo on a
  // new listing). A run after a real fence (state kept, as a hidden page
  // shown again) still puts back what the fence left "uploading", so a stale
  // item can't hold the queue's slots forever.
  useEffect(() => {
    mounted.current = true;
    if (fenced.current) {
      fenced.current = false;
      if (queueRef.current.some((item) => item.status === "uploading")) {
        update((current) =>
          current.map((item) =>
            item.status === "uploading"
              ? { ...item, status: "failed", error: "Upload interrupted — try again.", retryable: true }
              : item,
          ),
        );
      }
    }
    const waiting = parked.current;
    parked.current = [];
    for (const finish of waiting) finish();
    return () => {
      mounted.current = false;
      setTimeout(() => {
        if (mounted.current) return;
        // Fenced jobs never hand their slots back, so release them here.
        generation.current += 1;
        active.current = 0;
        parked.current = [];
        fenced.current = true;
        for (const item of queueRef.current) URL.revokeObjectURL(item.previewUrl);
      }, 0);
    };
  }, [update]);

  const uploading = items.some((item) => item.status === "queued" || item.status === "uploading");

  return { items, addFiles, retry, remove, clearDone, uploading };
}
