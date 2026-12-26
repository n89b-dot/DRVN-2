"use client";

import { unstable_rethrow } from "next/navigation";
import { useEffect, useOptimistic, useRef, useState, useTransition } from "react";

import {
  AuthIntentDialog,
  Badge,
  Block,
  Button,
  EmptyState,
  FieldError,
  Message,
  MessageComposer,
  MessageThread,
  Note,
  TextLink,
  TileHead,
  useFieldErrors,
} from "@/components/ui";
import { askQuestion, type CommerceState } from "@/features/commerce/actions";
import { clearActionFromAddress } from "@/lib/auth-intent";
import { useHydrated } from "@/lib/hooks/useHydrated";

export type QAItem = {
  id: string;
  parent_id: string | null;
  body: string;
  created_at: string;
  authorName: string;
  isSeller: boolean;
  optimistic?: boolean;
};

type SubmitQuestion = (formData: FormData, onSuccess?: () => void) => void;

function formatTimestamp(iso: string): string {
  const date = new Date(iso);
  const sameYear = date.getFullYear() === new Date().getFullYear();
  return date.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    year: sameYear ? undefined : "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

/** One question or reply, plus its own replies nested underneath. */
function Thread({
  item,
  replies,
  listingId,
  isLoggedIn,
  depth,
  action,
  pending,
  result,
}: {
  item: QAItem;
  replies: QAItem[];
  listingId: string;
  isLoggedIn: boolean;
  depth: number;
  action: SubmitQuestion;
  pending: boolean;
  result: CommerceState;
}) {
  const [replying, setReplying] = useState(false);
  const [draft, setDraft] = useState("");
  const [operationId, setOperationId] = useState("");

  const startReply = () => {
    if (!operationId) setOperationId(crypto.randomUUID());
    setReplying(true);
  };

  return (
    <div id={`q-${item.id}`} style={depth > 0 ? { marginLeft: 16 } : undefined}>
      <Message
        me={item.isSeller}
        who={item.authorName}
        whoEnd={item.isSeller && <Badge tone="ok" className="ml-2 normal-case">Seller</Badge>}
        body={item.body}
        meta={item.optimistic ? "Sending…" : formatTimestamp(item.created_at)}
      >
        {isLoggedIn && !replying && (
          <TextLink onClick={startReply} press className="justify-self-start text-label">
            Reply
          </TextLink>
        )}
        {replying && (
          <MessageComposer
            action={(formData) => action(formData, () => {
              setDraft("");
              setOperationId("");
              setReplying(false);
            })}
            className="mt-1"
            hidden={{ listing_id: listingId, parent_id: item.id, operation_id: operationId }}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            pending={pending}
            submitDisabled={!operationId || !draft.trim()}
            autoFocus
            inputLabel={`Reply to ${item.authorName}`}
            placeholder="Write a reply…"
            ghost={false}
            sendLabel={pending && result.operationId === operationId ? "Sending…" : "Send reply"}
            pendingLabel={pending && result.operationId === operationId ? "Sending…" : "Send reply"}
            after={
              <TextLink onClick={() => setReplying(false)} press className="text-label">
                Cancel
              </TextLink>
            }
          />
        )}
      </Message>
      {replies.map((child) => (
        <Thread
          key={child.id}
          item={child}
          replies={[]}
          listingId={listingId}
          isLoggedIn={isLoggedIn}
          depth={depth + 1}
          action={action}
          pending={pending}
          result={result}
        />
      ))}
    </div>
  );
}

/**
 * Q&A as annotations — 2px spines, never chat bubbles.
 *
 * Threaded: `listing_questions.parent_id` lets any reply hang off any
 * question or earlier reply, not just a single seller answer, so a buyer can
 * follow up and the seller (or another buyer) can keep answering down the
 * thread. Every message carries a visible timestamp and an `id={q-<id>}`
 * anchor so a link to a specific question or answer resolves directly to it.
 *
 * Signed out, "Ask a question" opens the shared auth-intent dialog, which
 * says why an account is needed and brings the visitor back here with
 * `?action=ask`. Back and signed in, the question box is in front of them
 * with the cursor in it. Nothing is asked for them.
 */
export function QASection({
  listingId,
  items,
  isLoggedIn,
  isSeller,
  path,
  resumeAsk = false,
}: {
  listingId: string;
  items: QAItem[];
  isLoggedIn: boolean;
  isSeller: boolean;
  /** The part's page: where signing in returns to. */
  path: string;
  /** The page was opened with `action=ask`. */
  resumeAsk?: boolean;
}) {
  const [state, setState] = useState<CommerceState>({});
  const [pending, startTransition] = useTransition();
  // Controlled fields must not replace what was typed before hydration
  // (see useHydrated): they stay disabled until the page is live.
  const ready = useHydrated();
  const [draft, setDraft] = useState("");
  const [operationId, setOperationId] = useState("");
  const [askAuth, setAskAuth] = useState(false);

  // Back from signing in to ask: the question box takes the cursor (which
  // brings it into view) once the page is live and the box can be typed in,
  // and `?action=ask` comes off the address so a reload doesn't do it again.
  const askForm = useRef<HTMLFormElement>(null);
  const resumed = useRef(false);
  useEffect(() => {
    if (!resumeAsk || !isLoggedIn || isSeller || !ready || resumed.current) return;
    resumed.current = true;
    clearActionFromAddress("ask", path);
    askForm.current?.querySelector<HTMLInputElement>('input[name="body"]')?.focus();
  }, [resumeAsk, isLoggedIn, isSeller, ready, path]);

  // The record is the receipt: the question appears in the thread the moment
  // it's sent, marked "Sending…" until the server revalidates. On failure
  // React reverts the optimistic entry automatically and `state.error`
  // explains what happened — no perceived-loss moment where the composer
  // clears and nothing appears.
  // An empty question is told so under the box, in the server's words.
  const askFields = useFieldErrors({ words: { body: "Write something first." } });
  const [optimisticItems, addOptimistic] = useOptimistic<QAItem[], QAItem>(
    items,
    (current, added) => [...current, added]
  );

  const submit: SubmitQuestion = (formData, onSuccess) => {
    const body = String(formData.get("body") ?? "").trim();
    const submittedOperationId = String(formData.get("operation_id") ?? "");
    startTransition(async () => {
      setState({ operationId: submittedOperationId });
      if (body && submittedOperationId) {
        addOptimistic({
          id: submittedOperationId,
          parent_id: String(formData.get("parent_id") ?? "") || null,
          body,
          created_at: new Date().toISOString(),
          authorName: isSeller ? "You (seller)" : "You",
          isSeller,
          optimistic: true,
        });
      }
      try {
        const result = await askQuestion({}, formData);
        setState(result);
        if (result.ok && result.operationId === submittedOperationId) onSuccess?.();
      } catch (error) {
        unstable_rethrow(error);
        setState({
          error: "The response was interrupted. Your text is still here — try sending it again.",
          operationId: submittedOperationId,
        });
      }
    });
  };

  const topLevel = optimisticItems.filter((i) => !i.parent_id);
  const repliesFor = (id: string) => optimisticItems.filter((i) => i.parent_id === id);

  // A raised block like Fitment and Buyer protection above it, at the
  // column's own gap.
  return (
    <Block>
      <TileHead
        label={isSeller ? "Buyers' questions" : "Questions for the seller"}
      />
      <Note className="!mt-1">
        {isSeller
          ? "Everyone can read these questions and answers. For anything private, buyers can message you."
          : "Everyone can read these questions and answers. For anything private, message the seller."}
      </Note>

      <MessageThread className="mt-3">
        {topLevel.map((q) => (
          <Thread
            key={q.id}
            item={q}
            replies={repliesFor(q.id)}
            listingId={listingId}
            isLoggedIn={isLoggedIn}
            depth={0}
            action={submit}
            pending={pending}
            result={state}
          />
        ))}
        {topLevel.length === 0 && (
          isSeller ? (
            <EmptyState icon="comment" title="No questions yet">
              Buyers&apos; questions appear here, and you&apos;re notified when one arrives. Your answer is
              public, so the next buyer sees it too.
            </EmptyState>
          ) : (
            <EmptyState icon="comment" title="No questions yet">
              Ask the seller anything — answers appear here for everyone.
            </EmptyState>
          )
        )}
      </MessageThread>

      {isLoggedIn && !isSeller && (
        <fieldset disabled={!ready} className="contents">
        <MessageComposer
          block
          formRef={askForm}
          action={(formData) => submit(formData, () => {
            setDraft("");
            setOperationId("");
          })}
          hidden={{ listing_id: listingId, operation_id: operationId }}
          value={draft}
          onChange={(event) => {
            if (!operationId) setOperationId(crypto.randomUUID());
            setDraft(event.target.value);
          }}
          validation={askFields.form}
          error={askFields.errors.body}
          inputLabel="Ask the seller a question"
          placeholder="Ask the seller a question…"
          pending={pending}
          sendLabel="Ask"
          pendingLabel="Ask"
          ghost={false}
        />
        </fieldset>
      )}
      {/* Signed out: the way in to asking, where the question box will be. */}
      {!isLoggedIn && !isSeller && (
        <div className="mt-6">
          <Button onClick={() => setAskAuth(true)}>Ask a question</Button>
          <AuthIntentDialog open={askAuth} onClose={() => setAskAuth(false)} intent="ask" returnPath={path} />
        </div>
      )}
      {state.error && (
        <FieldError aria-live="polite" className="mt-2">
          {state.error}
        </FieldError>
      )}
    </Block>
  );
}
