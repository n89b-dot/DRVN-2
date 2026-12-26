"use client";

import { unstable_rethrow, useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, useTransition, type ReactNode } from "react";

import {
  Button,
  buttonClass,
  Dialog,
  DialogActions,
  DialogPanel,
  DialogTitle,
  FieldError,
  HiddenField,
  Pressable,
  Select,
  TextArea,
  TextField,
  TextLink,
  useFieldErrors,
} from "@/components/ui";

/** What an action answers: done (with the words to say), refused (with the
 *  reason), or, for a bulk action, which of its ids failed and why. */
export type ActionDialogState =
  | { ok?: string; error?: string; results?: { done: number; failed: { id: string; error: string }[] } }
  | null;

export type ActionField =
  | { kind: "text"; name: string; label: string; hint?: string; optional?: boolean; /** What it starts with, to be corrected. */ defaultValue?: string }
  | {
      kind: "reason";
      name?: string;
      label?: string;
      placeholder?: string;
      /** The longest reason the action takes; 500 unless it says otherwise. */
      maxLength?: number;
    }
  | { kind: "amount"; name?: string; label: string; hint?: string }
  | {
      kind: "select";
      name: string;
      label: string;
      options: { value: string; label: string }[];
      /** Starts on this blank, unsubmittable choice instead of the first option —
       *  for answers that must never be given by default. */
      placeholder?: string;
    };

const UNCERTAIN = "We couldn't confirm whether this ran, so it isn't offered again here: reload before trying again.";

/**
 * One staff action, confirmed: a button opening the system Dialog with the
 * action's title, a note on what will happen, its fields with real labels, a
 * required reason, the answer said in place, and Cancel beside the one black
 * submit. Each command carries one request id until it is confirmed done, so
 * a second press after a refusal adopts the first instead of starting
 * another; when no answer comes back the dialog won't offer it again until
 * the page is reloaded. Success closes the dialog after a beat, so the
 * refreshed page underneath is what is seen next; a bulk action with
 * failures stays open to show them.
 *
 * `cannotUndo` adds "This can't be undone from here." above the buttons: only
 * where it is true, for an action with no way back on the same console.
 */
export function ActionDialog({
  action,
  title,
  trigger,
  triggerClassName = buttonClass(),
  triggerDisabled = false,
  hidden,
  fields,
  children,
  submitLabel,
  cannotUndo = false,
  confirmNote,
  onDone,
  uncertainMessage = UNCERTAIN,
  errorLink,
}: {
  action: (prev: ActionDialogState, formData: FormData) => Promise<ActionDialogState>;
  title: string;
  trigger: string;
  triggerClassName?: string;
  /** Disables the trigger without hiding it — e.g. a bulk action with nothing selected. */
  triggerDisabled?: boolean;
  /** Subject ids etc., rendered as hidden inputs. */
  hidden: Record<string, string>;
  fields: ActionField[];
  /** A field of the action's own (a CarPicker), above the listed ones. It posts
   *  with the form by its hidden fields. */
  children?: ReactNode;
  submitLabel: string;
  /** No way back from here: says so above the buttons. */
  cannotUndo?: boolean;
  /** A sentence above the form spelling out what will happen. */
  confirmNote?: string;
  /** Called with the action's words when it is done (a toast, say). */
  onDone?: (message: string) => void;
  /** Said when the request went out and no answer came back. */
  uncertainMessage?: string;
  /** A link after a refusal whose words match, to where it is followed up. */
  errorLink?: { when: RegExp; href: string; label: string };
}) {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  const [state, setState] = useState<ActionDialogState>(null);
  const [pending, setPending] = useState(false);
  // RR-15: the request went out and no answer came back. Whether it ran is
  // unknown, so this dialog won't offer the command again — reopening it
  // included — until the operator has reloaded and looked.
  const [uncertain, setUncertain] = useState(false);
  // Done: the command ran. Submit stays off until the dialog is opened
  // again, through the beat before it closes and while a bulk action's
  // failures are read: a second press would send a new id, a second refund.
  const [done, setDone] = useState(false);
  const inFlight = useRef(false);
  // One id per command the operator means to issue: a second press after
  // "pending" or a refusal re-sends the same id, so a money action can adopt
  // the request it already started instead of starting another. A new id is
  // taken only once the command is confirmed done.
  const requestId = useRef<string | null>(null);
  const idBase = useId();
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const validation = useFieldErrors({
    words: Object.fromEntries(fields.filter((f) => f.kind === "reason").map((f) => [f.name ?? "reason", "Give a reason."])),
  });

  useEffect(() => {
    // Partial failures (bulk actions) stay open — the admin needs to read
    // which ids failed and why, not have that swept away after a beat.
    if (state?.ok && !state.results?.failed.length) {
      closeTimer.current = setTimeout(() => setOpen(false), 1200);
    }
    return () => {
      if (closeTimer.current) clearTimeout(closeTimer.current);
    };
  }, [state]);

  // A transition, so a redirect the action already followed (MFA step-up)
  // lands in Next's redirect boundary instead of a second navigation.
  const [, startTransition] = useTransition();

  function submit(formData: FormData) {
    if (inFlight.current || done) return;
    inFlight.current = true;
    if (closeTimer.current) clearTimeout(closeTimer.current);
    setState(null);
    setPending(true);
    requestId.current ??= crypto.randomUUID();
    formData.set("request_id", requestId.current);
    startTransition(async () => {
      try {
        const result = await action(state, formData);
        setState(result);
        if (result?.ok) {
          setDone(true);
          requestId.current = null;
          onDone?.(result.ok);
          router.refresh();
        }
      } catch (error) {
        unstable_rethrow(error);
        setUncertain(true);
        setState({
          error: uncertainMessage,
        });
      } finally {
        inFlight.current = false;
        setPending(false);
      }
    });
  }

  return (
    <>
      <Pressable type="button" className={triggerClassName} disabled={triggerDisabled} onClick={() => {
          if (closeTimer.current) clearTimeout(closeTimer.current);
          if (!uncertain) setState(null);
          setDone(false);
          setOpen(true);
        }}>
        {trigger}
      </Pressable>
      <Dialog open={open} onClose={() => { if (!pending) setOpen(false); }} label={title}>
        <DialogPanel>
          <DialogTitle className="mb-1">{title}</DialogTitle>
          {confirmNote && <p className="mb-3 text-label text-ink-3">{confirmNote}</p>}

          <form
            {...validation.form}
            onSubmit={(event) => {
              event.preventDefault();
              // A reason left empty says so under its field (DESIGN.md, "Validation").
              if (validation.refuses(event)) return;
              void submit(new FormData(event.currentTarget));
            }}
            className="grid gap-3"
          >
            {Object.entries(hidden).map(([name, value]) => (
              <HiddenField key={name} name={name} value={value} />
            ))}

            {children}
            {fields.map((f, i) => {
              const fieldId = `${idBase}-${i}`;
              if (f.kind === "reason") {
                return (
                  <TextArea
                    key={fieldId}
                    id={fieldId}
                    label={f.label ?? "Reason (recorded in the audit log)"}
                    name={f.name ?? "reason"}
                    required
                    error={validation.errors[f.name ?? "reason"]}
                    rows={3}
                    maxLength={f.maxLength ?? 500}
                    placeholder={f.placeholder ?? "Why — visible to other admins forever"}
                  />
                );
              }
              if (f.kind === "text") {
                return <TextField key={fieldId} id={fieldId} name={f.name} label={f.label} optional={f.optional} hint={f.hint} defaultValue={f.defaultValue} maxLength={255} autoComplete="off" />;
              }
              if (f.kind === "amount") {
                return (
                  <TextField
                    key={fieldId}
                    id={fieldId}
                    label={f.label}
                    hint={f.hint}
                    name={f.name ?? "amount"}
                    // Text, not a number input: an amount is typed as it is
                    // written ("1,250"), and the action reads it (src/lib/money.ts).
                    type="text"
                    inputMode="decimal"
                    autoComplete="off"
                    placeholder="Leave blank for the full amount"
                  />
                );
              }
              return (
                <Select key={fieldId} id={fieldId} label={f.label} name={f.name} required error={validation.errors[f.name]} defaultValue={f.placeholder ? "" : undefined}>
                    {f.placeholder && (
                      <option value="" disabled>
                        {f.placeholder}
                      </option>
                    )}
                    {f.options.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                </Select>
              );
            })}

            {state?.error && (
              <FieldError aria-live="polite">
                {state.error}
                {errorLink && errorLink.when.test(state.error) && (
                  <>
                    {" "}
                    <TextLink href={errorLink.href}>{errorLink.label}</TextLink>
                  </>
                )}
              </FieldError>
            )}
            {state?.results && state.results.failed.length > 0 && (
              <FieldError as="div" aria-live="polite">
                <p>{state.results.failed.length} could not be applied:</p>
                <ul className="mt-1 list-disc pl-4">
                  {state.results.failed.map((f) => (
                    <li key={f.id}>
                      {f.id.slice(0, 8)} — {f.error}
                    </li>
                  ))}
                </ul>
              </FieldError>
            )}

            {cannotUndo && !uncertain && <p className="text-label text-ink-3">This can&apos;t be undone from here.</p>}
            <DialogActions>
              <Button disabled={pending} onClick={() => setOpen(false)}>
                Cancel
              </Button>
              {uncertain ? (
                <Button
                  variant="live"
                  onClick={() => {
                    setUncertain(false);
                    setState(null);
                    setOpen(false);
                    router.refresh();
                  }}
                >
                  Reload to see what happened
                </Button>
              ) : (
                <Button type="submit" variant="live" disabled={pending || done} className={pending ? "opacity-60" : undefined}>
                  {pending ? "Working…" : submitLabel}
                </Button>
              )}
            </DialogActions>
          </form>
        </DialogPanel>
      </Dialog>
    </>
  );
}
