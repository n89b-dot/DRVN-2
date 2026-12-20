"use client";

import { useId, useState, useSyncExternalStore, useTransition, type ReactNode } from "react";
import { unstable_rethrow, useRouter } from "next/navigation";

import { Button, ChatComposer, FieldHint, PlainSelect, ResultNote } from "@/components/ui";
import { useHydrated } from "@/lib/hooks/useHydrated";
import { uploadImages, type UploadImagesResult } from "@/lib/media-upload";
import { deleteStagedIfUnconsumed } from "@/lib/media-staging";

import type { CommerceState } from "./action-types";
import {
  EMPTY_DRAFT,
  discardDraft,
  draftKey,
  getDraft,
  subscribeDrafts,
  updateDraft,
  type Draft,
  type PendingPhoto,
  type Submission,
} from "./conversation-drafts";
import { sendThreadMessage } from "./message-actions";

export type ComposerDeal = { key: string; label: string };

const MAX_PHOTOS = 4;

const UNCONFIRMED = "Couldn't confirm your message was sent. Your draft is still here, and retrying won't send it twice.";

/**
 * Reply box for a person-first conversation. Every message is about one of
 * the deals between the two people (the send action still requires an order
 * or offer the sender is party to), so the composer carries an "About" picker
 * defaulting to the most relevant deal. Photos upload privately to
 * `message-photos/<me>/<them>/` and travel with the message as paths.
 *
 * The reply itself lives in conversation-drafts.ts, not here, so opening the
 * conversation from its peek, or coming back to it, finds all of it: words,
 * photos still uploading, the deal it is about, and a send that was never
 * confirmed. That send keeps its identity and content until the server
 * answers or the member discards it.
 */
export function ConversationComposer({
  meId,
  otherId,
  otherFirstName,
  deals,
  defaultDealKey,
  floating,
  quiet = false,
}: {
  meId: string;
  otherId: string;
  otherFirstName: string;
  deals: ComposerDeal[];
  defaultDealKey: string | null;
  /** Passed to ChatComposer — floats above the pinned composer. */
  floating?: ReactNode;
  /** An offer is waiting on this member's decision: that is the view's
   *  black button, so Send is grey. */
  quiet?: boolean;
}) {
  const router = useRouter();
  // Controlled fields must not replace what was typed before hydration
  // (see useHydrated): they stay disabled until the page is live.
  const hydrated = useHydrated();
  const key = draftKey(meId, otherId);
  const draft = useSyncExternalStore(subscribeDrafts, () => getDraft(key), () => EMPTY_DRAFT);
  const { body, photos, submission, sending } = draft;
  const written = Boolean(body || photos.length || submission);
  const has = (deal: string | null): deal is string => Boolean(deal) && deals.some((d) => d.key === deal);
  // An empty box is about the deal picked in it, else the default. Once
  // something is written the deal belongs to the reply, and neither a live
  // refresh nor a new default moves it; if that deal is gone, the member
  // picks again rather than DRVN picking for them.
  const [picked, setPicked] = useState<string | null>(null);
  const fallbackKey = has(defaultDealKey) ? defaultDealKey : deals[0]?.key ?? "";
  const emptyKey = has(picked) ? picked : fallbackKey;
  const dealKey = written ? (has(draft.dealKey) ? draft.dealKey : "") : emptyKey;
  const [photoNote, setPhotoNote] = useState<string | null>(null);
  const topicId = useId();

  const uploading = photos.some((p) => !p.path && !p.error);
  const ready = photos.filter((p) => p.path);
  const canSend = !submission && Boolean(dealKey) && !uploading && (body.trim().length > 0 || ready.length > 0);

  /** The box is empty again: it stays on the deal it was on. */
  const restOn = (deal: string | null) => setPicked(deal && deal !== fallbackKey ? deal : null);

  /** A change by the member; a message already sent can't be changed. */
  function write(change: (current: Draft) => Partial<Draft>): Draft | null {
    if (getDraft(key).submission) return null;
    const next = updateDraft(key, (current) => ({ dealKey: current.dealKey ?? emptyKey, ...change(current) }));
    if (next === EMPTY_DRAFT) restOn(dealKey);
    return next;
  }

  function pickDeal(deal: string) {
    setPicked(deal);
    if (written) write(() => ({ dealKey: deal }));
  }

  async function addPhotos(files: File[]) {
    const room = MAX_PHOTOS - getDraft(key).photos.length;
    if (room <= 0) {
      setPhotoNote(`Up to ${MAX_PHOTOS} photos per message.`);
      return;
    }
    const chosen = files.slice(0, room);
    const staged: PendingPhoto[] = chosen.map((file) => ({ id: crypto.randomUUID(), preview: URL.createObjectURL(file), path: null, url: null }));
    const started = write((current) => ({ photos: [...current.photos, ...staged] }));
    if (!started) return;
    setPhotoNote(files.length > room ? `Up to ${MAX_PHOTOS} photos per message — the rest were left out.` : null);

    let result: UploadImagesResult;
    try {
      result = await uploadImages({ files: chosen, bucket: "message-photos", pathPrefix: `${meId}/${otherId}`, normalize: true });
    } catch {
      result = { uploaded: [], failed: [] };
    }
    // This box may be gone by now: the answer goes to the draft, by photo,
    // and only if it is still the same draft.
    const settled = updateDraft(
      key,
      (current) => ({
        photos: current.photos.map((photo) => {
          const index = staged.findIndex((s) => s.id === photo.id);
          if (index === -1) return photo;
          const done = result.uploaded.find((u) => u.file === chosen[index]);
          if (done) return { ...photo, path: done.path, url: done.url };
          return { ...photo, error: result.failed.find((f) => f.file === chosen[index])?.reason ?? "Photo upload failed." };
        }),
      }),
      started.generation,
    );
    // Removed while it uploaded, or the draft is gone: the file isn't needed.
    for (const done of result.uploaded) {
      if (!settled?.photos.some((photo) => photo.path === done.path)) void deleteStagedIfUnconsumed(done.url).catch(() => {});
    }
  }

  function removePhoto(id: string) {
    const photo = getDraft(key).photos.find((p) => p.id === id);
    if (!photo || !write((current) => ({ photos: current.photos.filter((p) => p.id !== id) }))) return;
    if (photo.url) void deleteStagedIfUnconsumed(photo.url).catch(() => {});
  }

  // A transition, so a redirect the action already followed — the sign-in
  // redirect when the session has ended, for one — lands in Next's redirect
  // boundary instead of being followed a second time.
  const [, startTransition] = useTransition();

  /** Sends the reply, or the one already waiting for an answer, as it was. */
  function send() {
    const current = getDraft(key);
    if (current.sending) return;
    const message: Submission | null =
      current.submission ??
      (canSend
        ? { messageId: crypto.randomUUID(), body, dealKey, recipientId: otherId, attachments: ready.map((p) => p.path!), uncertain: false }
        : null);
    if (!message) return;
    const started = updateDraft(key, () => ({ submission: message, sending: true, notice: null }))!;
    setPhotoNote(null);
    const [kind, id] = message.dealKey.split(":");
    const data = new FormData();
    data.set("sender_id", meId);
    data.set("message_id", message.messageId);
    data.set("body", message.body);
    data.set(kind === "order" ? "order_id" : kind === "listing" ? "listing_id" : "offer_id", id);
    // A listing enquiry names who it's to: the seller, or — answering — the buyer.
    if (kind === "listing") data.set("recipient_id", message.recipientId);
    for (const path of message.attachments) data.append("attachment", path);
    /** The answer is for this message alone, whatever the box holds by now. */
    const settle = (change: Partial<Draft>) =>
      updateDraft(key, (now) => (now.submission?.messageId === message.messageId ? change : {}), started.generation);
    /** It may have been delivered: keep it exactly as sent. */
    const unknown = (notice: string) => settle({ submission: { ...message, uncertain: true }, sending: false, notice });
    startTransition(async () => {
      let result: CommerceState;
      try {
        result = await sendThreadMessage({}, data);
      } catch (error) {
        unknown(UNCONFIRMED);
        unstable_rethrow(error);
        return;
      }
      if (result.ok) {
        if (getDraft(key).generation === started.generation) {
          discardDraft(key);
          restOn(message.dealKey);
        }
        router.refresh();
      } else if (result.unconfirmed) {
        unknown(UNCONFIRMED);
      } else if (message.uncertain) {
        // A refusal now says nothing about the attempt before it.
        unknown(result.error ?? UNCONFIRMED);
      } else {
        // Refused, so nothing was sent: it can be changed and sent afresh.
        settle({ submission: null, sending: false, notice: result.error ?? null });
      }
    });
  }

  // Sent, never confirmed: the member sends it again or lets it go.
  const unanswered = Boolean(submission) && !sending;

  // Nothing left to write about. A reply already sent is still the member's
  // to send again or let go, whatever became of its deal (a seller pausing
  // the part takes its enquiry away from the buyer).
  if (!deals.length && !submission) {
    return (
      <FieldHint>
        Messages here are about an order or an offer between you and {otherFirstName}. There isn&apos;t one open to reply to.
      </FieldHint>
    );
  }

  return (
    <fieldset disabled={!hydrated} className="contents">
    <ChatComposer
      value={body}
      onValueChange={(value) => void write(() => ({ body: value }))}
      onSend={send}
      canSend={canSend}
      pending={sending}
      locked={unanswered}
      placeholder={`Message ${otherFirstName}…`}
      inputLabel={`Message ${otherFirstName}`}
      onFiles={(files) => void addPhotos(files)}
      attachDisabled={photos.length >= MAX_PHOTOS}
      floating={floating}
      quiet={quiet || unanswered}
      topic={
        deals.length > 1 || !dealKey ? (
          <>
            <label htmlFor={topicId}>About</label>
            <PlainSelect unstyled id={topicId} value={dealKey} onChange={(event) => pickDeal(event.target.value)} disabled={Boolean(submission)}>
              {!dealKey && (
                <option value="" disabled>
                  {submission ? "A deal that's no longer here" : "Choose what this reply is about"}
                </option>
              )}
              {deals.map((deal) => (
                <option key={deal.key} value={deal.key}>
                  {deal.label}
                </option>
              ))}
            </PlainSelect>
          </>
        ) : (
          `About ${deals[0].label}`
        )
      }
      photos={photos.map((photo) => ({ id: photo.id, preview: photo.preview, ready: Boolean(photo.path), error: photo.error }))}
      onRemovePhoto={submission ? undefined : removePhoto}
      below={
        <>
          <ResultNote error={draft.notice ?? photoNote ?? photos.find((p) => p.error)?.error} />
          {unanswered && (
            <div className="mt-2 flex flex-wrap gap-2">
              <Button variant={quiet ? "default" : "live"} onClick={send}>
                Retry sending
              </Button>
              <Button variant="ghost" onClick={() => discardDraft(key)}>
                Discard reply
              </Button>
            </div>
          )}
        </>
      }
    />
    </fieldset>
  );
}
