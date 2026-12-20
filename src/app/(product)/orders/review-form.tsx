"use client";

import { useId, useState } from "react";

import { submitReview, type CommerceState } from "@/features/commerce/actions";
import { useRecoverableAction } from "@/features/commerce/use-recoverable-action";
import { useHydrated } from "@/lib/hooks/useHydrated";
import {
  Badge,
  Button,
  FieldError,
  FieldHint,
  HiddenField,
  Pressable,
  SectionLabel,
  TextArea,
} from "@/components/ui";

const MAX_LEN = 1000;
const MIN_LEN = 5;
const STAR_LABELS = ["1 star", "2 stars", "3 stars", "4 stars", "5 stars"];

export function ReviewForm({
  orderId,
  revieweeName,
}: {
  orderId: string;
  revieweeName: string;
}) {
  const [state, post, pending] = useRecoverableAction<CommerceState>(
    submitReview,
    "Couldn't confirm your review was posted. Your rating and text are still here; retry with the same review.",
  );
  // Controlled fields must not replace what was typed before hydration
  // (see useHydrated): they stay disabled until the page is live.
  const ready = useHydrated();
  const [rating, setRating] = useState<number | null>(null);
  const [body, setBody] = useState("");
  const legendId = useId();
  const bodyId = useId();

  if (state.ok) {
    return <Badge tone="ok" role="status">Review posted — thanks</Badge>;
  }

  const trimmed = body.trim();
  const bodyTooShort = trimmed.length > 0 && trimmed.length < MIN_LEN;
  const canSubmit = rating !== null && !bodyTooShort;
  const alreadyReviewed = state.error === "You've already reviewed this order.";

  return (
    <form onSubmit={(event) => { event.preventDefault(); void post(new FormData(event.currentTarget)); }} aria-busy={pending} className="grid gap-3">
      <fieldset disabled={!ready} className="contents">
      <HiddenField name="order_id" value={orderId} />
      <HiddenField name="rating" value={rating ?? ""} />

      <fieldset disabled={pending} className="grid gap-2 border-0 p-0">
        <SectionLabel as="legend" id={legendId} className="block">
          Rate {revieweeName} for order {orderId.slice(0, 8).toUpperCase()}
        </SectionLabel>
        <div role="radiogroup" aria-labelledby={legendId} aria-describedby={rating === null ? `${legendId}-hint` : undefined} className="flex gap-1">
          {[1, 2, 3, 4, 5].map((n) => (
            <Pressable key={n} type="button" role="radio" aria-checked={rating === n} aria-label={STAR_LABELS[n - 1]} onClick={() => setRating(n)} className="star-pick" data-on={rating !== null && n <= rating ? "true" : undefined}>
              ★
            </Pressable>
          ))}
        </div>
        {rating === null && <FieldHint as="span" id={`${legendId}-hint`}>Pick a rating to leave a review.</FieldHint>}
      </fieldset>

      <TextArea
        id={bodyId}
        label={<>Review {revieweeName}</>}
        optional
        disabled={pending}
        name="body"
        value={body}
        onChange={(event) => setBody(event.target.value.slice(0, MAX_LEN))}
        maxLength={MAX_LEN}
        rows={3}
        className="max-w-none"
        placeholder="What was it like dealing with them?"
        hint={
          <>
            {body.length}/{MAX_LEN}
            {bodyTooShort ? ` — add at least ${MIN_LEN} characters, or leave it blank` : ""}
          </>
        }
      />

      <Button type="submit" variant="live" disabled={pending || !canSubmit} className="w-fit">
        {pending ? "Posting…" : "Leave review"}
      </Button>

      {state.error && (
        <FieldError aria-live="polite">
          {alreadyReviewed ? "You've already reviewed this order." : state.error}
        </FieldError>
      )}
      </fieldset>
    </form>
  );
}
