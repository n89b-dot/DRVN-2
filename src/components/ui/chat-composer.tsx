"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";

import { Button } from "./button";
import { Icon } from "./icons";
import { Pressable } from "./pressable";

/** A photo picked to send with the message, shown above the field until it
 *  goes. Its preview is a local object URL. */
export type ChatPhoto = {
  id: string;
  preview: string;
  /** Uploaded and ready to send; drawn faded until then. */
  ready: boolean;
  /** Why it failed to upload; named in its picture's description. */
  error?: string | null;
};

/**
 * The conversation composer (`.chatbox`): an auto-growing field, an optional
 * photo button and one Send, pinned to the bottom of the viewport. On a
 * keyboard-and-mouse device Enter sends and Shift+Enter adds a line; on touch
 * Return always adds a line and Send sends — the way every phone messenger
 * behaves.
 *
 * Visual + keyboard contract only. The owning feature holds the draft,
 * uploads, the send action and its result, and passes content: `topic`
 * (what the message is about, or the picker for it) and `photos` (those
 * waiting to send, each with a remove). The feature never types the
 * composer's own markup.
 *
 * `quiet` makes Send grey, for a view that already has its black button
 * (one to a view): an offer waiting on a decision above the thread.
 *
 * `locked` keeps the message as it is, readable but not editable, while the
 * feature asks about it in `below` (a send that was never confirmed).
 */
export function ChatComposer({
  value,
  onValueChange,
  onSend,
  canSend,
  pending = false,
  locked = false,
  placeholder,
  inputLabel,
  maxLength = 4000,
  onFiles,
  attachLabel = "Add photos",
  attachDisabled = false,
  topic,
  photos,
  onRemovePhoto,
  quiet = false,
  above,
  below,
  floating,
}: {
  value: string;
  onValueChange: (value: string) => void;
  onSend: () => void;
  /** Whether there is anything to send (text or photos). */
  canSend: boolean;
  pending?: boolean;
  /** The message can be read but not changed. */
  locked?: boolean;
  placeholder: string;
  inputLabel: string;
  maxLength?: number;
  /** When set, a photo button opens an image picker and hands over the files. */
  onFiles?: (files: File[]) => void;
  attachLabel?: string;
  attachDisabled?: boolean;
  /** First above the field: what the message is about, or a picker for it. */
  topic?: ReactNode;
  /** Photos waiting to send, drawn above the field, after `above`. */
  photos?: ChatPhoto[];
  /** Each waiting photo's remove button calls this with its id. */
  onRemovePhoto?: (id: string) => void;
  /** Send is grey: the view's black button is something else. */
  quiet?: boolean;
  /** Above the field, between `topic` and `photos` — anything else the
   *  feature needs there (what the photos are for). */
  above?: ReactNode;
  /** Under the field — the send result. */
  below?: ReactNode;
  /** Floats just above the pinned composer, clear of the field — a "new
   *  messages" jump, say. Anything placed over the thread at the bottom of
   *  the viewport would sit under the composer. */
  floating?: ReactNode;
}) {
  const field = useRef<HTMLTextAreaElement>(null);
  const inputId = useId();

  // Grow with the text up to the CSS max-height, then scroll inside.
  useEffect(() => {
    const el = field.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [value]);

  function submitsOnEnter() {
    return typeof window !== "undefined" && window.matchMedia("(pointer: fine)").matches;
  }

  return (
    <form
      className="chatbox"
      data-testid="chat-composer"
      aria-busy={pending}
      onSubmit={(event) => {
        event.preventDefault();
        if (canSend && !pending) onSend();
      }}
    >
      {floating && <div className="chatbox__float">{floating}</div>}
      {topic ? <div className="chatbox__topic">{topic}</div> : null}
      {above}
      {photos && photos.length > 0 ? (
        <div className="chatbox__pending">
          {photos.map((photo) => (
            <span key={photo.id} className="chatbox__thumb" title={photo.error ?? undefined}>
              {/* A local object URL preview: never optimised. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={photo.preview}
                alt={photo.error ? `Failed: ${photo.error}` : "Photo to send"}
                className={photo.ready ? undefined : "is-waiting"}
              />
              {onRemovePhoto ? (
                <Pressable type="button" onClick={() => onRemovePhoto(photo.id)} aria-label="Remove photo">
                  ×
                </Pressable>
              ) : null}
            </span>
          ))}
        </div>
      ) : null}
      <div className="chatbox__row">
        {onFiles && (
          <label className="chatbox__attach" title={attachLabel}>
            <span className="sr-only">{attachLabel}</span>
            <Icon name="image" />
            <input
              type="file"
              accept="image/*"
              multiple
              className="sr-only"
              disabled={attachDisabled || pending || locked}
              onChange={(event) => {
                const files = Array.from(event.target.files ?? []);
                event.target.value = "";
                if (files.length) onFiles(files);
              }}
            />
          </label>
        )}
        <label htmlFor={inputId} className="sr-only">
          {inputLabel}
        </label>
        <textarea
          id={inputId}
          ref={field}
          rows={1}
          className="chatbox__input"
          value={value}
          maxLength={maxLength}
          placeholder={placeholder}
          disabled={pending}
          readOnly={locked}
          onChange={(event) => onValueChange(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
            if (!submitsOnEnter()) return;
            event.preventDefault();
            if (canSend && !pending) onSend();
          }}
        />
        <Button type="submit" variant={quiet ? "default" : "live"} disabled={!canSend} loading={pending} pendingLabel="Sending…">
          Send
        </Button>
      </div>
      {below}
    </form>
  );
}
