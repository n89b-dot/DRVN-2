/**
 * The reply a member is writing to someone: its words, photos, the deal it
 * is about and, once sent, the exact message that is waiting for an answer.
 * One owner for the whole reply (second review, findings 1, 12, 13 and 14),
 * so the composer can be drawn again anywhere (the peek, the full
 * conversation) and find all of it.
 *
 * Kept in this tab's memory only, never in storage: a reload forgets it.
 * Keyed by the member as well as the person, and the previous member's are
 * discarded when the account changes (LiveInbox).
 */

export type PendingPhoto = { id: string; preview: string; path: string | null; url: string | null; error?: string };

/** A message as it was sent, frozen: a retry sends this and nothing else. */
export type Submission = Readonly<{
  messageId: string;
  body: string;
  dealKey: string;
  recipientId: string;
  attachments: readonly string[];
  /** An attempt ended without an answer, so it may have been delivered. */
  uncertain: boolean;
}>;

export type Draft = Readonly<{
  body: string;
  photos: readonly PendingPhoto[];
  /** The deal it was started about, or the member picked. */
  dealKey: string | null;
  submission: Submission | null;
  sending: boolean;
  /** What the last attempt to send came back with. */
  notice: string | null;
  /** Which draft this is. Late answers (an upload, a send) name the one they
   *  belong to, so they never touch a newer draft or revive a gone one. */
  generation: number;
}>;

export const EMPTY_DRAFT: Draft = Object.freeze({
  body: "",
  photos: Object.freeze([]) as readonly PendingPhoto[],
  dealKey: null,
  submission: null,
  sending: false,
  notice: null,
  generation: 0,
});

const drafts = new Map<string, Draft>();
const listeners = new Set<() => void>();
let generations = 0;

export const draftKey = (meId: string, otherId: string) => `${meId}:${otherId}`;

export function getDraft(key: string): Draft {
  return drafts.get(key) ?? EMPTY_DRAFT;
}

export function subscribeDrafts(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function put(key: string, next: Draft | null) {
  const before = getDraft(key);
  if (next) drafts.set(key, next);
  else drafts.delete(key);
  // A preview is let go of when its photo leaves the draft, once.
  const kept = new Set(next?.photos.map((photo) => photo.id));
  for (const photo of before.photos) if (!kept.has(photo.id)) URL.revokeObjectURL(photo.preview);
  for (const listener of listeners) listener();
}

/**
 * Changes the draft as it is now. With `generation`, only if it is still that
 * draft; null when it isn't. A draft with nothing left in it is gone.
 */
export function updateDraft(key: string, change: (draft: Draft) => Partial<Draft>, generation?: number): Draft | null {
  const current = getDraft(key);
  if (generation !== undefined && current.generation !== generation) return null;
  const next: Draft = { ...current, ...change(current), generation: current.generation || ++generations };
  put(key, next.body || next.photos.length || next.submission ? next : null);
  return getDraft(key);
}

export function discardDraft(key: string) {
  if (drafts.has(key)) put(key, null);
}

/** The account signed in here is this one: every other member's drafts go. */
export function keepOnlyDraftsOf(meId: string) {
  for (const key of [...drafts.keys()]) if (!key.startsWith(`${meId}:`)) discardDraft(key);
}

/** This member signed out, or someone else signed in. */
export function discardDraftsOf(meId: string) {
  for (const key of [...drafts.keys()]) if (key.startsWith(`${meId}:`)) discardDraft(key);
}

/** For tests: forget every draft. */
export function forgetDraftsForTest() {
  for (const key of [...drafts.keys()]) discardDraft(key);
}
