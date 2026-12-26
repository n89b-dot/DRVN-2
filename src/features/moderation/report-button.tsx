"use client";

import { unstable_rethrow } from "next/navigation";
import { useEffect, useId, useRef, useState, useTransition } from "react";

import {
  AuthIntentDialog,
  Badge,
  Button,
  Dialog,
  DialogPanel,
  DialogTitle,
  FieldError,
  FieldHint,
  HiddenField,
  Select,
  TextArea,
  TextLink,
} from "@/components/ui";
import { clearActionFromAddress } from "@/lib/auth-intent";

import { fileReport, type ReportState } from "./actions";

export type ReportSubject = "listing" | "user" | "car";

const SUBJECT_WORDS: Record<ReportSubject, { trigger: string; owner: string }> = {
  listing: { trigger: "Report this listing", owner: "seller" },
  user: { trigger: "Report this member", owner: "user" },
  // N53: a build's details, description or photos (20261107220010).
  car: { trigger: "Report this build", owner: "owner" },
};

const REASON_OPTIONS = [
  { value: "prohibited_item", label: "Prohibited item (airbags, cats, VIN parts…)" },
  { value: "counterfeit", label: "Counterfeit or replica sold as genuine" },
  { value: "stolen_goods", label: "Possibly stolen" },
  { value: "scam_or_fraud", label: "Scam or fraud" },
  { value: "offensive_content", label: "Offensive content" },
  { value: "wrong_category", label: "Miscategorised" },
  { value: "copyright", label: "Uses my photos or work without permission" },
  { value: "other", label: "Something else" },
];

/**
 * The report button (Rev E item 13). Quiet by design — a jumplink, not a
 * signal-red control — opening the shared Dialog with a labelled reason
 * select.
 *
 * Signed out, the trigger opens the shared auth-intent dialog, which says
 * why an account is needed and brings the visitor back to `path` with
 * `?action=report`. Back and signed in, the report dialog is open and ready
 * to fill in. A report is never sent for them.
 *
 * Given `open` and `onOpenChange` it draws no trigger: something else opens
 * the dialog (a "Report" row in a Menu), and focus goes back to whatever had
 * it when the dialog opened. Only for a signed-in member.
 */
export function ReportButton({
  subjectType,
  subjectId,
  subjectLabel,
  isLoggedIn,
  triggerLabel,
  context,
  path,
  resume = false,
  open: openAsked,
  onOpenChange,
}: {
  subjectType: ReportSubject;
  subjectId: string;
  subjectLabel: string;
  isLoggedIn: boolean;
  /** Overrides "Report this listing/seller" — e.g. "Report" in a conversation header. */
  triggerLabel?: string;
  /** Where the report was filed from, prefixed to the detail for the review
   *  queue — e.g. "From conversation <id>", so a reviewer can open the thread. */
  context?: string;
  /** The page it is on: where signing in returns to. Without it, the
   *  address the visitor is at when they press it. */
  path?: string;
  /** The page was opened with `action=report`. */
  resume?: boolean;
  /** Opened from elsewhere: no trigger is drawn. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const controlled = openAsked !== undefined;
  // Back from signing in, the dialog is open on first render (state from
  // props, as Make an offer does it), and only for a signed-in member.
  const [openOwn, setOpenOwn] = useState(() => resume && isLoggedIn && !controlled);
  // Signed out: where the shared dialog returns to, once the trigger is pressed.
  const [authPath, setAuthPath] = useState<string | null>(null);
  const open = controlled ? openAsked : openOwn;
  const setOpen = (next: boolean) => (controlled ? onOpenChange?.(next) : setOpenOwn(next));
  const reportId = useRef<string | null>(null);
  const [detail, setDetail] = useState("");
  const [reason, setReason] = useState(REASON_OPTIONS[0].value);
  const [state, setState] = useState<ReportState>(null);
  const [pending, setPending] = useState(false);
  const inFlight = useRef(false);
  // A transition, so a redirect the action already followed — the sign-in
  // redirect when the session has ended, for one — lands in Next's redirect
  // boundary instead of being followed a second time.
  const [, startTransition] = useTransition();

  function submit(data: FormData) {
    if (inFlight.current) return;
    inFlight.current = true;
    setPending(true);
    reportId.current ??= crypto.randomUUID();
    data.set("report_id", reportId.current);
    startTransition(async () => {
      try { setState(await fileReport(state, data)); }
      catch (error) { unstable_rethrow(error); setState({ error: "Couldn't confirm your report was filed. Your details are still here; try again." }); }
      finally { inFlight.current = false; setPending(false); }
    });
  }
  const idBase = useId();

  // `?action=report` comes off the address once, so a reload (or a shared
  // link) doesn't open the dialog again.
  const cleared = useRef(false);
  useEffect(() => {
    if (!resume || !isLoggedIn || !path || cleared.current) return;
    cleared.current = true;
    clearActionFromAddress("report", path);
  }, [resume, isLoggedIn, path]);

  return (
    <>
      {controlled ? null : (
        <TextLink tone="fine" press onClick={() => {
            if (!isLoggedIn) {
              setAuthPath(path ?? window.location.pathname);
              return;
            }
            setOpen(true);
          }}>
          {triggerLabel ?? SUBJECT_WORDS[subjectType].trigger}
        </TextLink>
      )}

      {!controlled && !isLoggedIn && (
        <AuthIntentDialog open={authPath !== null} onClose={() => setAuthPath(null)} intent="report" returnPath={authPath ?? path ?? "/"} />
      )}

      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        label={`Report ${subjectLabel}`}
      >
        <DialogPanel className="text-left">
          <DialogTitle>Report {subjectLabel}</DialogTitle>
          <FieldHint className="mt-1">
            Goes straight to DRVN&apos;s review queue. The {SUBJECT_WORDS[subjectType].owner}{" "}
            isn&apos;t told who reported.
          </FieldHint>
          {/* The reason always holds a choice, so nothing here can be left
              empty: the browser's bubble is switched off. */}
          <form noValidate onSubmit={(event) => { event.preventDefault(); void submit(new FormData(event.currentTarget)); }} className="mt-4 flex flex-col gap-3">
            <HiddenField name="subject_type" value={subjectType} />
            <HiddenField name="subject_id" value={subjectId} />
            {context && <HiddenField name="context" value={context} />}
            <Select
              id={`${idBase}-reason`}
              label={<>What&apos;s wrong</>}
              name="reason"
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              disabled={pending}
              required
              className="max-w-none"
              hint={
                /* R69-dmca: a report flags it for review; a rights holder's
                   formal notice is what a takedown acts on. */
                reason === "copyright" && (
                  <>
                    Own the rights? Send a <TextLink href="/copyright">copyright notice</TextLink> as well, so we can
                    act on it formally.
                  </>
                )
              }
            >
                {REASON_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
            </Select>
            <TextArea
              id={`${idBase}-detail`}
              label="Anything that helps"
              optional
              name="detail"
              value={detail}
              onChange={(event) => setDetail(event.target.value)}
              readOnly={pending}
              rows={3}
              maxLength={1000}
              placeholder="What you saw, where"
            />
            {state?.error && (
              <FieldError aria-live="polite">
                {state.error}
              </FieldError>
            )}
            {state?.ok ? (
              <Badge as="p" tone="ok" role="status" aria-live="polite">
                {state.ok}
              </Badge>
            ) : (
              <Button variant="live" type="submit" disabled={pending}>
                {pending ? "Sending…" : "Send report"}
              </Button>
            )}
          </form>
        </DialogPanel>
      </Dialog>
    </>
  );
}
