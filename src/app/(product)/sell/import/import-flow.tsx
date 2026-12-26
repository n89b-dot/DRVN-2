"use client";

import { unstable_rethrow, useRouter } from "next/navigation";
import {
  useActionState,
  useCallback,
  useEffect,
  useRef,
  useState,
  useTransition,
} from "react";

import {
  Alert,
  Block,
  Button,
  Checkbox,
  Deck,
  HiddenField,
  Note,
  ObjectRow,
  RowList,
  Ruler,
  Statement,
  Stepper,
  TextArea,
  TextField,
  TextLink,
  useFieldErrors,
} from "@/components/ui";
import type { ImportProgress } from "@/lib/listing-import/engine";

import {
  chooseImportItem,
  pollImport,
  providePasteFallback,
  retryImport,
  startPasteImport,
  startUrlImport,
  type ImportStartState,
} from "./actions";

/**
 * The import flow: source in (URL or pasted post) → honest progress driven by
 * the real backend states → the seller lands in the normal sell form.
 * Failures degrade forward — a refused page becomes the paste path with the
 * URL kept; nothing sends the seller back to the start.
 */

const POLL_MS = 1600;

function progressSteps(progress: ImportProgress | null) {
  const status = progress?.status ?? "pending";
  const stage =
    status === "pending" || status === "fetching"
      ? 0
      : status === "extracting"
        ? 1
        : status === "importing_media"
          ? 2
          : 3;
  const mode = (i: number): "done" | "now" | "todo" =>
    stage > i ? "done" : stage === i ? "now" : "todo";
  return [
    { label: "Reading your listing", state: mode(0) },
    { label: "Organizing the details", state: mode(1) },
    {
      label:
        progress && progress.imagesImported > 0
          ? `Bringing over photos — ${progress.imagesImported} so far`
          : "Bringing over photos",
      state: mode(2),
    },
    { label: "Preparing your listing", state: mode(3) },
  ];
}

export function ImportFlow({
  attested,
  resumeImportId,
  initialUrl = null,
  urlRefused = false,
  startInPaste = false,
}: {
  /** Content-rights acknowledgement already on file for this account. */
  attested: boolean;
  /** An in-flight import to pick back up (deep link / bounce-back). */
  resumeImportId: string | null;
  /** A link handed over from List a part (`?url=`): it fills the field, and nothing is read until Import listing. */
  initialUrl?: string | null;
  /** What was typed on List a part was not a link the import takes: said
   *  under the field until something is typed. */
  urlRefused?: boolean;
  /** Open on the paste form (`?paste=1`). */
  startInPaste?: boolean;
}) {
  const router = useRouter();
  /** Overrides the action-derived import id: a fresh id (resume) or "cleared". */
  const [importOverride, setImportOverride] = useState<string | null>(
    resumeImportId,
  );
  const [progress, setProgress] = useState<ImportProgress | null>(null);
  const [pasteOpen, setPasteOpen] = useState(startInPaste);
  const [fatal, setFatal] = useState<string | null>(null);
  const errorRef = useRef<HTMLDivElement>(null);
  const pollingRef = useRef(false);

  const [urlState, urlAction, urlPending] = useActionState<
    ImportStartState,
    FormData
  >(startUrlImport, null);
  const [pasteState, pasteAction, pastePending] = useActionState<
    ImportStartState,
    FormData
  >(startPasteImport, null);
  const [fallbackState, fallbackAction, fallbackPending] = useActionState<
    ImportStartState,
    FormData
  >(providePasteFallback, null);

  // The import being worked: derived from whichever start action produced
  // one, unless explicitly overridden (resume deep-link, or "start over").
  const startedId =
    fallbackState?.importId ??
    pasteState?.importId ??
    urlState?.importId ??
    null;

  // Adjust-state-during-render: a NEW start-action result supersedes any
  // earlier "cleared" override and stale progress/error.
  const [prevStartedId, setPrevStartedId] = useState<string | null>(null);
  if (startedId !== prevStartedId) {
    setPrevStartedId(startedId);
    if (startedId) {
      setImportOverride(null);
      setProgress(null);
      setFatal(null);
    }
  }

  const importId =
    importOverride === "cleared" ? null : (importOverride ?? startedId);

  // Choosing an item and retrying are Server Actions called from a click.
  // They run in a transition, so a redirect the action already followed —
  // the sign-in redirect when the session has ended, for one — lands in
  // Next's redirect boundary instead of being followed a second time. Any
  // other failure needs nothing here: the import is durable and the poll loop
  // below picks it back up from wherever the server got to.
  const [, startStep] = useTransition();
  function runStep(step: () => Promise<ImportProgress | { error: string }>) {
    setProgress(null);
    startStep(async () => {
      try {
        const result = await step();
        if ("error" in result) setFatal(result.error);
        else setProgress(result);
      } catch (error) {
        unstable_rethrow(error);
      }
    });
  }

  const ready = progress?.status === "ready" && !progress.multipleItems;

  // Poll loop: each poll advances one durable step server-side.
  const poll = useCallback(async () => {
    if (!importId || pollingRef.current) return;
    pollingRef.current = true;
    try {
      const result = await pollImport(importId);
      if ("error" in result) {
        setFatal(result.error);
        setImportOverride("cleared");
        setProgress(null);
      } else {
        setProgress(result);
      }
    } catch {
      // Transient network blip — the next tick retries.
    } finally {
      pollingRef.current = false;
    }
  }, [importId]);

  useEffect(() => {
    if (!importId) return;
    const kick = setTimeout(() => void poll(), 0);
    const timer = setInterval(() => void poll(), POLL_MS);
    return () => {
      clearTimeout(kick);
      clearInterval(timer);
    };
  }, [importId, poll]);

  // Ready → the review IS the sell form.
  useEffect(() => {
    if (ready && importId) router.push(`/sell?import=${importId}`);
  }, [ready, importId, router]);

  // A blocking failure moves focus to the explanation (a11y §35).
  useEffect(() => {
    if (progress?.status === "failed" || fatal) errorRef.current?.focus();
  }, [progress?.status, fatal]);

  const [refusedShown, setRefusedShown] = useState(urlRefused);
  // The box must be ticked to go on: left empty, it says so on its own line
  // (DESIGN.md, "Validation"). One form is on screen at a time.
  const attest = useFieldErrors({
    words: { attest_ownership: "Tick this to confirm the listing is yours to use." },
  });
  const attestField = !attested && (
    <Checkbox
      id="import-attest"
      name="attest_ownership"
      label="This is my own listing — or content I have permission to use."
      hint="Asked once; remembered on your account."
      required
      error={attest.errors.attest_ownership}
      fieldClassName="!mb-0"
    />
  );

  // ---------------------------------------------------------------- source
  if (!importId && !progress) {
    const pasteRequired = urlState?.pasteRequired;
    return (
      <Deck className="!pb-0">
        {fatal && (
          <div ref={errorRef} tabIndex={-1}>
            <Alert tone="live" role="alert" title="That import didn't make it">
              {fatal}
            </Alert>
          </div>
        )}

        <Block className="flex flex-col gap-4">
          {!pasteOpen && !pasteRequired && (
            <form action={urlAction} {...attest.form} className="flex flex-col gap-3">
              <TextField
                id="import-url"
                name="source_url"
                label="Paste the listing URL"
                placeholder="https://…"
                hint="Facebook Marketplace, a forum thread, anywhere."
                inputMode="url"
                autoComplete="off"
                className="max-w-none"
                defaultValue={initialUrl ?? undefined}
                onInput={() => setRefusedShown(false)}
                error={urlState?.error ?? (refusedShown ? "That doesn't look like a link. Start it with https://" : undefined)}
              />
              {attestField}
              <div className="flex flex-wrap items-center gap-3">
                {/* The page's one action: the large pill, across the block on a phone. */}
                <Button type="submit" variant="live" size="l" loading={urlPending} pendingLabel="Starting…" className="max-[700px]:w-full">Import listing</Button>
                <TextLink onClick={() => setPasteOpen(true)}>
                  Paste your listing&apos;s text instead →
                </TextLink>
              </div>
            </form>
          )}

          {(pasteOpen || pasteRequired) && (
            <form action={pasteAction} {...attest.form} className="flex flex-col gap-3">
              {pasteRequired && (
                <>
                  <Alert
                    title={`${pasteRequired.label} can't be read directly`}
                  >
                    Paste the listing you&apos;ve already written and we&apos;ll do
                    the rest — the link stays attached to your listing&apos;s
                    history.
                  </Alert>
                  <HiddenField name="source_url" value={pasteRequired.url} />
                </>
              )}
              <TextArea
                id="import-paste"
                name="post_text"
                label="Your existing listing"
                rows={8}
                maxLength={20000}
                placeholder="Paste the whole listing"
                className="!max-w-none"
                error={pasteState?.error}
                hint={
                  'Any format, any mess — e.g. "FS: IE intercooler mk7 GTI/R, some bent fins, $450 shipped OBO". We\'ll organize it; you add photos on the next screen.'
                }
              />
              {attestField}
              <div className="flex flex-wrap items-center gap-3">
                <Button type="submit" variant="live" size="l" loading={pastePending} pendingLabel="Starting…" className="max-[700px]:w-full">Build my listing</Button>
                {!pasteRequired && (
                  <TextLink onClick={() => setPasteOpen(false)}>
                    ← Back to the link
                  </TextLink>
                )}
              </div>
            </form>
          )}
          {/* Said once on the page: the foot leaves the 48 hours out. Blocks
              are told apart by colour, so no line above it. */}
          <Note plain>
            DRVN reads only the page you paste. Nothing publishes without you,
            and an import you do not finish expires after 48 hours.
          </Note>
        </Block>
      </Deck>
    );
  }

  // ---------------------------------------------------------- multi-item
  if (
    progress?.status === "ready" &&
    progress.multipleItems &&
    progress.items?.length
  ) {
    return (
      <Deck className="!pb-0">
        <Alert
          title={`We found ${progress.items.length} parts in this listing`}
          role="status"
        >
          Which one are you listing? You can import the others afterwards.
        </Alert>
        <Block>
          <RowList>
            {progress.items.map((item, index) => (
              <ObjectRow
                key={`${index}-${item.label}`}
                title={item.label}
                meta={item.priceText || undefined}
                onClick={() =>
                  runStep(() => chooseImportItem(progress.id, index))
                }
              />
            ))}
          </RowList>
        </Block>
      </Deck>
    );
  }

  // ---------------------------------------------------------------- failed
  if (progress?.status === "failed" || progress?.status === "expired") {
    const expired = progress.status === "expired";
    return (
      <Deck className="!pb-0">
        <div ref={errorRef} tabIndex={-1}>
          <Alert
            tone="live"
            role="alert"
            title={
              expired ? "This import expired" : "We hit a wall reading that"
            }
          >
            {expired
              ? "Imports keep for 48 hours. Start it again — it only takes a moment."
              : progress.errorMessage}
          </Alert>
        </div>

        {progress.needsPaste && !expired && (
          <Block as="form" action={fallbackAction} className="flex flex-col gap-3">
            <HiddenField name="import_id" value={progress.id} />
            <TextArea
              id="import-fallback"
              name="post_text"
              label="Paste the listing you already wrote"
              rows={8}
              maxLength={20000}
              placeholder="Copy the text of your original listing and drop it here."
              className="!max-w-none"
              error={fallbackState?.error}
              hint="Same import — the link stays attached, nothing starts over."
            />
            <div>
              <Button type="submit" variant="live" loading={fallbackPending} pendingLabel="Continuing…">Finish the import</Button>
            </div>
          </Block>
        )}

        <div className="flex flex-wrap items-center gap-3">
          {progress.retryable && !expired && (
            // The one next thing, black; beside the paste form, whose
            // Finish the import is the black one, it stays outlined.
            <Button
              type="button"
              variant={progress.needsPaste ? "ghost" : "live"}
              onClick={() => runStep(() => retryImport(progress.id))}
            >
              Try again
            </Button>
          )}
          <TextLink
            onClick={() => {
              setImportOverride("cleared");
              setProgress(null);
              setFatal(null);
            }}
          >
            Start a different import →
          </TextLink>
        </div>
      </Deck>
    );
  }

  // --------------------------------------------------------------- working
  return (
    <Deck className="!pb-0">
      <Block role="status" aria-live="polite" className="flex flex-col gap-6">
        <Statement as="p" size="xs">
          {ready ? (
            <>
              <strong>Ready</strong> — opening your listing…
            </>
          ) : (
            <>
              Building <strong>your draft</strong>
            </>
          )}
        </Statement>
        {!ready && <Ruler sweep />}
        <Stepper steps={progressSteps(progress)} label="Import progress" />
        <Note>
          This usually takes under half a minute. Nothing publishes without your
          say-so.
        </Note>
      </Block>
    </Deck>
  );
}
