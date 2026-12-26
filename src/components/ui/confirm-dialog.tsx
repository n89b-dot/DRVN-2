"use client";

import { useState } from "react";

import { Dialog, DialogPanel, DialogTitle } from "./dialog";
import { SectionLabel } from "./section-label";
import { FieldError } from "./field-message";
import type { FieldValidation } from "./use-field-errors";

export type ConfirmDialogProps = {
  title: string;
  /** What happens if the user confirms — a bullet list, or custom content. */
  consequences: string[] | React.ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  /** Marks a money/inventory-affecting or irreversible action. The confirm is
   * the dialog's one black button either way: the open dialog is the view, and
   * danger is said in the consequences, never in red (DESIGN.md). */
  destructive?: boolean;
  /** Trigger content, rendered inside the opening button. Left off with
   *  `open`: something else opens it (a row of a Menu). */
  children?: React.ReactNode;
  /** Opened from elsewhere: the dialog draws no button of its own and
   *  `onOpenChange` hears it close. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  triggerClassName?: string;
  triggerDisabled?: boolean;
  /** Form-action mode: rendered as `<form action={formAction}>` inside the dialog. */
  formAction?: (formData: FormData) => void | Promise<void>;
  /** Explicit client submission retains fields and owns completion feedback. */
  onSubmit?: (formData: FormData) => void | Promise<void>;
  /** Hidden inputs for form-action mode, e.g. `{ order_id: id }`. */
  hidden?: Record<string, string>;
  /** Callback mode — used when there's no form to submit. */
  onConfirm?: () => void | Promise<void>;
  pending?: boolean;
  error?: string | null;
  /** Extra fields rendered above the buttons — e.g. a reason input. */
  fields?: React.ReactNode;
  /** `useFieldErrors().form`, when `fields` holds one that must be filled
   *  in: an empty one stops the confirm and says so on its own line. */
  validation?: FieldValidation;
  /** Typed confirmation for the irreversible tier: the confirm button stays
   *  disabled until the user types this exact string (e.g. what the car is called). */
  confirmText?: string;
};

/**
 * One accessible two-step confirmation, built on the shared Dialog primitive.
 *
 * Three bespoke versions of this existed (listing delete, order cancel, admin
 * actions) plus one bare `confirm()` — none stated what would actually
 * change, and the browser confirm had no styling, no consequences, and
 * doesn't work in tests. This says what changes, whether it's reversible,
 * and any money/inventory impact, every time.
 */
export function ConfirmDialog({
  title,
  consequences,
  confirmLabel,
  cancelLabel = "Keep it",
  destructive = false,
  children,
  triggerClassName = "relbtn !static",
  triggerDisabled = false,
  formAction,
  onSubmit,
  hidden,
  onConfirm,
  pending = false,
  error,
  fields,
  validation,
  confirmText,
  open: openFromOutside,
  onOpenChange,
}: ConfirmDialogProps) {
  const [openHere, setOpenHere] = useState(false);
  const controlled = openFromOutside !== undefined;
  const open = controlled ? openFromOutside : openHere;
  const setOpen = (next: boolean) => {
    if (!controlled) setOpenHere(next);
    onOpenChange?.(next);
  };
  const [typed, setTyped] = useState("");
  const confirmBlocked = Boolean(confirmText) && typed.trim() !== confirmText;

  const list = Array.isArray(consequences) ? (
    <ul className="mt-2 grid gap-1 list-disc pl-4 text-label leading-relaxed text-ink-3">
      {consequences.map((c, i) => (
        <li key={i}>{c}</li>
      ))}
    </ul>
  ) : (
    consequences
  );

  const content = (
    <DialogPanel>
      <DialogTitle className="mb-1">{title}</DialogTitle>
      {list}
      {fields}
      {confirmText && (
        <div className="field mt-3 !mb-0">
          <SectionLabel as="label" htmlFor="confirm-text-gate">
            Type <b className="text-ink normal-case">{confirmText}</b> to confirm
          </SectionLabel>
          <input
            id="confirm-text-gate"
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            autoComplete="off"
            className="ctl max-w-none"
          />
        </div>
      )}
      {error && (
        <FieldError aria-live="polite" className="mt-2">
          {error}
        </FieldError>
      )}
      <div className="mt-4 flex flex-wrap gap-2">
        <button type="button" onClick={() => setOpen(false)} className="btn btn--ghost">
          {cancelLabel}
        </button>
        <button
          type={formAction || onSubmit ? "submit" : "button"}
          onClick={formAction || onSubmit ? undefined : () => onConfirm?.()}
          disabled={pending || confirmBlocked}
          // Busy keeps the fill (DESIGN.md, "Saying it worked"): only a
          // button that cannot be pressed is grey.
          aria-busy={pending || undefined}
          className="btn btn--live"
          data-destructive={destructive || undefined}
        >
          {pending ? "Working…" : confirmLabel}
        </button>
      </div>
    </DialogPanel>
  );

  return (
    <>
      {!controlled && (
        <button
          type="button"
          className={triggerClassName}
          onClick={() => setOpen(true)}
          disabled={triggerDisabled}
        >
          {children}
        </button>
      )}
      <Dialog open={open} onClose={() => setOpen(false)} label={title}>
        {formAction || onSubmit ? (
          <form
            action={formAction}
            noValidate={validation?.noValidate}
            onInput={validation?.onInput}
            onChange={validation?.onChange}
            onSubmit={(event) => {
              // A field left empty stops it here and says so (DESIGN.md, "Validation").
              validation?.onSubmit(event);
              if (event.defaultPrevented || !onSubmit) return;
              event.preventDefault();
              if (pending || confirmBlocked) return;
              void onSubmit(new FormData(event.currentTarget));
            }}
          >
            {Object.entries(hidden ?? {}).map(([name, value]) => (
              <input key={name} type="hidden" name={name} value={value} />
            ))}
            {content}
          </form>
        ) : (
          content
        )}
      </Dialog>
    </>
  );
}
