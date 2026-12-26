"use client";

import { useId, useRef, useState } from "react";

import {
  acceptRefund,
  addDisputeEvidence,
  closeDispute,
  escalateDispute,
  offerRefund,
  type CommerceState,
} from "@/features/commerce/actions";
import { DISPUTE_CATEGORIES } from "@/features/commerce/disputes";
import {
  Badge,
  Button,
  ConfirmDialog,
  FieldError,
  HiddenField,
  PhotoAction,
  PhotoTile,
  PlainInput,
  Select,
  TextArea,
  TextField,
} from "@/components/ui";
import { cx } from "@/lib/format";
import { formatPrice } from "@/lib/payments/fee";
import { uploadFailureMessage, uploadImages } from "@/lib/media-upload";
import { useRecoverableAction } from "@/features/commerce/use-recoverable-action";

function Result({ state }: { state: CommerceState }) {
  if (!state.error && !state.ok) return null;
  return (
    state.error ? (
      <FieldError aria-live="polite">
        {state.error}
      </FieldError>
    ) : (
      <Badge as="p" tone="ok" role="alert" aria-live="polite">
        {state.ok}
      </Badge>
    )
  );
}

/** Buyer-only. Rendered once dispatch has happened, or — for "item never
 *  arrived" only — once the latest delivery date frozen at purchase has
 *  passed on an undispatched order; see order/[id]/page.tsx. The database
 *  (open_order_dispute) re-checks the stage and window either way. */
export function ReportProblemForm({
  orderId,
  categories = DISPUTE_CATEGORIES,
  label = "Report a problem",
  variant = "default",
  className,
}: {
  orderId: string;
  categories?: typeof DISPUTE_CATEGORIES;
  /** The button's words: "Report it never arrived" at the top of a late order. */
  label?: string;
  /** Black when it is the order's next move; otherwise grey. */
  variant?: "default" | "live";
  /** Layout only: the open form's width where it sits. */
  className?: string;
}) {
  const [state, setState] = useState<CommerceState>({});
  const [pending, setPending] = useState(false);
  const submitting = useRef(false);
  const [open, setOpen] = useState(false);
  const uid = useId();

  if (!open) {
    return (
      <Button variant={variant} type="button" onClick={() => setOpen(true)}>
        {label}
      </Button>
    );
  }

  return (
    <form className={cx("grid gap-3", className)} onSubmit={async event => {
      event.preventDefault();
      if (submitting.current) return;
      submitting.current = true; setPending(true); setState({});
      const form = new FormData(event.currentTarget);
      try {
        const response = await fetch(`/api/orders/${orderId}/dispute`, {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ category: form.get("category"), reason: form.get("reason") }),
          signal: AbortSignal.timeout(30000),
        });
        const result: CommerceState = await response.json();
        if (!response.ok || result.error) { setState({ error: result.error || "The dispute could not be opened." }); return; }
        // A full navigation is independent of a stalled Server Action transition.
        // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- deliberate full document load (4aef789): router.push would re-enter the stalled transition this escapes
        window.location.assign(`/orders/${orderId}`);
      } catch { setState({ error: "The result could not be confirmed. Reload the order before trying again." }); }
      finally { submitting.current = false; setPending(false); }
    }}>
      <HiddenField name="order_id" value={orderId} />
      <Select
        id={`${uid}-category`}
        label="What went wrong"
        name="category"
        required
        defaultValue={categories.length === 1 ? categories[0].value : ""}
        className="!max-w-none"
      >
          <option value="" disabled>
            Choose one…
          </option>
          {categories.map((c) => (
            <option key={c.value} value={c.value}>
              {c.label}
            </option>
          ))}
      </Select>
      <TextArea
        id={`${uid}-reason`}
        label="Details"
        optional
        name="reason"
        rows={4}
        maxLength={1000}
        placeholder="Anything that helps the seller understand what happened…"
      />
      <div className="flex gap-2">
        <Button variant="live" type="submit" disabled={pending}>
          {pending ? "Opening…" : "Open dispute"}
        </Button>
        <Button variant="ghost" type="button" onClick={() => setOpen(false)}>
          Cancel
        </Button>
      </div>
      <Result state={state} />
    </form>
  );
}

/** Seller-only. Offers a full or partial refund on a disputed order — money
 *  doesn't move until the buyer accepts. */
export function RefundOfferForm({
  orderId,
  totalCents,
}: {
  orderId: string;
  totalCents: number;
}) {
  const [state, action, pending] = useRecoverableAction<CommerceState>(offerRefund);

  if (state.ok) return <Result state={state} />;

  return (
    <form onSubmit={(event) => { event.preventDefault(); void action(new FormData(event.currentTarget)); }} className="grid gap-3">
      <HiddenField name="order_id" value={orderId} />
      <TextField
        id={`refund-amount-${orderId}`}
        label="Refund amount"
        name="amount"
        inputMode="decimal"
        placeholder={(totalCents / 100).toFixed(2)}
        prefix="$"
        className="!max-w-none"
        fieldClassName="!mb-0"
        hint={`Leave empty for the full ${formatPrice(totalCents)}. A partial refund settles the dispute and the buyer keeps the item — useful when return postage makes no sense.`}
      />
      <Button variant="live" type="submit" disabled={pending}>
        {pending ? "Sending…" : "Offer this refund"}
      </Button>
      <Result state={state} />
    </form>
  );
}

/** Buyer-only. Accepts the seller's outstanding refund offer. It asks first
 *  (DESIGN.md, "Dialogs and sheets"): accepting moves the money and settles
 *  the dispute, and a settled dispute is final. */
export function AcceptRefundButton({
  orderId,
  offerCents,
  offeredAt,
  sellerName,
  variant,
}: {
  orderId: string;
  offerCents: number;
  /** Who offered it, for the question. */
  sellerName: string;
  /** The offer's own time: with the amount, it names the offer the buyer
   *  saw, so a later offer is never accepted from this button. */
  offeredAt: string;
  /** Black when accepting is the order's next move; grey while DRVN decides
   *  or a return runs. */
  variant?: "live";
}) {
  const [state, action, pending] = useRecoverableAction<CommerceState>(acceptRefund);
  const [asking, setAsking] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const amount = formatPrice(offerCents);

  return (
    <form ref={form} onSubmit={(event) => { event.preventDefault(); void action(new FormData(event.currentTarget)); }} className="grid gap-2">
      <HiddenField name="order_id" value={orderId} />
      <HiddenField name="refund_offered_at" value={offeredAt} />
      <HiddenField name="refund_offer_cents" value={String(offerCents)} />
      <Button variant={variant} disabled={pending} onClick={() => setAsking(true)}>
        {pending ? "Confirming…" : `Accept ${amount} refund`}
      </Button>
      <Result state={state} />
      {/* The yes closes the question and sends the form, as the button did. */}
      <ConfirmDialog
        open={asking}
        onOpenChange={setAsking}
        title={`Accept the ${amount} refund from ${sellerName}?`}
        consequences={[
          `Sends ${amount} back to the way you paid`,
          "Closes the dispute for good: you can't open another on this order",
        ]}
        confirmLabel={`Accept ${amount} refund`}
        cancelLabel="Not now"
        onConfirm={() => {
          setAsking(false);
          form.current?.requestSubmit();
        }}
      />
    </form>
  );
}

/** Buyer-only. "Ask DRVN to step in" — the explicit escalation, shown once
 *  the seller-response window has passed. The server re-checks every rule. */
export function EscalateDisputeButton({ orderId }: { orderId: string }) {
  const [state, action, pending] = useRecoverableAction<CommerceState>(escalateDispute);

  if (state.ok) return <Result state={state} />;

  return (
    <form onSubmit={(event) => { event.preventDefault(); void action(new FormData(event.currentTarget)); }} className="grid gap-2">
      <HiddenField name="order_id" value={orderId} />
      <Button type="submit" disabled={pending}>
        {pending ? "Escalating…" : "Ask DRVN to step in"}
      </Button>
      <Result state={state} />
    </form>
  );
}

/** Either party. Uploads a photo into the dispute-evidence bucket, then
 *  records it against the dispute. Mirrors the sell form's upload flow. */
export function DisputeEvidenceForm({ orderId, userId }: { orderId: string; userId: string }) {
  const [state, action, pending] = useRecoverableAction<CommerceState>(addDisputeEvidence);
  // dispute-evidence is private (0027) — the object has no fetchable public
  // URL, so `path` (submitted as `url`) is the bare storage path and
  // `previewUrl` is a local blob: URL for the pre-submit thumbnail only.
  const [path, setPath] = useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [clearedFor, setClearedFor] = useState<CommerceState | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  function clearStaged() {
    setPath(null);
    setPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
  }

  // A successful attach clears the staged photo so the next one can follow —
  // derived during render (each action returns a fresh state object), not in
  // an effect.
  if (state.ok && state !== clearedFor) {
    setClearedFor(state);
    clearStaged();
  }

  async function handleFile(files: FileList | null) {
    const file = files?.[0];
    if (!file) return;
    setUploadError(null);
    setUploading(true);
    try {
      // Evidence keeps its original bytes (no re-encode) and Storage only
      // takes it at `<uploader>/<order>/<file>` while this order is disputed
      // (20261107203000). uploadImages ledgers it, so a photo never attached
      // is reclaimed after 48h.
      const { uploaded, failed } = await uploadImages({
        files: [file],
        bucket: "dispute-evidence",
        pathPrefix: `${userId}/${orderId}`,
      });
      if (failed.length) return setUploadError(uploadFailureMessage(failed));
      setPath(uploaded[0].path);
      setPreviewUrl(URL.createObjectURL(file));
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  return (
    <form onSubmit={(event) => { event.preventDefault(); void action(new FormData(event.currentTarget)); }} className="grid gap-2">
      <HiddenField name="order_id" value={orderId} />
      <HiddenField name="url" value={path ?? ""} />
      <PlainInput ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => handleFile(e.target.files)} />
      {path ? (
        <>
          <PhotoTile as="span" className="self-start">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {previewUrl && <img src={previewUrl} alt="Evidence photo, ready to attach" />}
            <PhotoAction onClick={() => clearStaged()} aria-label="Remove photo">
              ✕
            </PhotoAction>
          </PhotoTile>
          <PlainInput name="note" maxLength={500} placeholder="What does this photo show? — optional" className="max-w-none" aria-label="Evidence note" />
          <Button variant="live" type="submit" disabled={pending} className="justify-self-start">
            {pending ? "Attaching…" : "Attach to the dispute"}
          </Button>
        </>
      ) : (
        <Button variant="ghost" type="button" onClick={() => fileRef.current?.click()} disabled={uploading} className="justify-self-start">
          {uploading ? "Uploading…" : "+ Add a photo"}
        </Button>
      )}
      {uploadError && (
        <FieldError aria-live="polite">
          {uploadError}
        </FieldError>
      )}
      <Result state={state} />
    </form>
  );
}

/** Buyer-only. Closes the dispute with no refund — "resolved, no action
 *  needed". It asks first (DESIGN.md, "Dialogs and sheets"): a closed
 *  dispute is final, and the order never takes another. */
export function CloseDisputeButton({ orderId }: { orderId: string }) {
  const [state, action, pending] = useRecoverableAction<CommerceState>(closeDispute);
  const [asking, setAsking] = useState(false);
  const form = useRef<HTMLFormElement>(null);

  return (
    <form ref={form} onSubmit={(event) => { event.preventDefault(); void action(new FormData(event.currentTarget)); }} className="grid gap-2">
      <HiddenField name="order_id" value={orderId} />
      <Button variant="ghost" disabled={pending} onClick={() => setAsking(true)}>
        {pending ? "Closing…" : "Resolved — no action needed"}
      </Button>
      <Result state={state} />
      {/* The yes closes the question and sends the form, as the button did. */}
      <ConfirmDialog
        open={asking}
        onOpenChange={setAsking}
        title="Close this dispute?"
        consequences={[
          "Closes the dispute with no refund",
          "It's final: you can't open another dispute on this order",
        ]}
        confirmLabel="Close the dispute"
        cancelLabel="Not now"
        onConfirm={() => {
          setAsking(false);
          form.current?.requestSubmit();
        }}
      />
    </form>
  );
}
