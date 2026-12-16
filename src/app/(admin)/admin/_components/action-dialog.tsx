"use client";

import { unstable_rethrow, useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, useTransition } from "react";

import {
  Button,
  buttonClass,
  Dialog,
  DialogPanel,
  FieldError,
  HiddenField,
  Pressable,
  Select,
  TextArea,
  TextField,
  TextLink,
} from "@/components/ui";
import type { AdminActionState } from "@/lib/admin/actions";

import { announceAdminAction } from "./admin-action-toast";

export type ActionField =
  | { kind: "text"; name: string; label: string; hint?: string; optional?: boolean }
  | { kind: "reason"; name?: string; label?: string; placeholder?: string }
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

/**
 * One pattern for every admin mutation: a trigger button opening the shared
 * accessible Dialog, a form with real <label htmlFor> associations (the
 * microlabel-with-no-association mistake stops here), hidden subject ids, a
 * required reason, and the outcome surfaced inline. Success closes the dialog
 * after a beat so the refreshed data underneath is what the admin sees next.
 */
export function ActionDialog({
  action,
  title,
  trigger,
  triggerClassName = buttonClass(),
  triggerDisabled = false,
  hidden,
  fields,
  submitLabel,
  danger = false,
  confirmNote,
}: {
  action: (prev: AdminActionState, formData: FormData) => Promise<AdminActionState>;
  title: string;
  trigger: string;
  triggerClassName?: string;
  /** Disables the trigger without hiding it — e.g. a bulk action with nothing selected. */
  triggerDisabled?: boolean;
  /** Subject ids etc., rendered as hidden inputs. */
  hidden: Record<string, string>;
  fields: ActionField[];
  submitLabel: string;
  /** Marks a money-moving or destructive action. The submit is the dialog's
   * one black button either way; danger is said in words, never in red. */
  danger?: boolean;
  /** A sentence above the form spelling out what will happen. */
  confirmNote?: string;
}) {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  const [state, setState] = useState<AdminActionState>(null);
  const [pending, setPending] = useState(false);
  // RR-15: the request went out and no answer came back. Whether it ran is
  // unknown, so this dialog won't offer the command again — reopening it
  // included — until the operator has reloaded and looked.
  const [uncertain, setUncertain] = useState(false);
  const inFlight = useRef(false);
  // One id per command the operator means to issue: a second press after
  // "pending" or a refusal re-sends the same id, so a money action can adopt
  // the request it already started instead of starting another. A new id is
  // taken only once the command is confirmed done.
  const requestId = useRef<string | null>(null);
  const idBase = useId();
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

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
    if (inFlight.current) return;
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
          requestId.current = null;
          announceAdminAction(result.ok);
          router.refresh();
        }
      } catch (error) {
        unstable_rethrow(error);
        setUncertain(true);
        setState({
          error:
            "We couldn't confirm whether this ran, so it isn't offered again here: reload the console before trying again. A provider action (refund, transfer) whose outcome stays unknown is listed under Audit log → Needs reconciliation.",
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
          setOpen(true);
        }}>
        {trigger}
      </Pressable>
      <Dialog open={open} onClose={() => { if (!pending) setOpen(false); }} label={title} align="center">
        <DialogPanel>
          <h2 className="mb-1 font-display text-body font-semibold tracking-tight">{title}</h2>
          {confirmNote && <p className="mb-3 text-label text-dim">{confirmNote}</p>}

          <form
            onSubmit={(event) => {
              event.preventDefault();
              void submit(new FormData(event.currentTarget));
            }}
            className="grid gap-3"
          >
            {Object.entries(hidden).map(([name, value]) => (
              <HiddenField key={name} name={name} value={value} />
            ))}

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
                    rows={3}
                    maxLength={500}
                    placeholder={f.placeholder ?? "Why — visible to other admins forever"}
                  />
                );
              }
              if (f.kind === "text") {
                return <TextField key={fieldId} id={fieldId} name={f.name} label={f.label} optional={f.optional} hint={f.hint} maxLength={255} autoComplete="off" />;
              }
              if (f.kind === "amount") {
                return (
                  <TextField
                    key={fieldId}
                    id={fieldId}
                    label={f.label}
                    hint={f.hint}
                    name={f.name ?? "amount"}
                    type="number"
                    inputMode="decimal"
                    step="0.01"
                    min="0.01"
                    placeholder="Leave blank for the full amount"
                  />
                );
              }
              return (
                <Select key={fieldId} id={fieldId} label={f.label} name={f.name} required defaultValue={f.placeholder ? "" : undefined}>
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
                {/reconcil/i.test(state.error) && (
                  <>
                    {" "}
                    <TextLink href="/admin/audit#pending">
                      Pending operations →
                    </TextLink>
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
              <Button
                type="submit"
                variant="live"
                data-destructive={danger || undefined}
                disabled={pending}
                className={pending ? "opacity-60" : undefined}
              >
                {pending ? "Working…" : submitLabel}
              </Button>
            )}
          </form>
        </DialogPanel>
      </Dialog>
    </>
  );
}
