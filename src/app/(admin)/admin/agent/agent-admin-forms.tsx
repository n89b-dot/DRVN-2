"use client";

import { useRef, useState, useTransition, type ReactNode } from "react";
import { unstable_rethrow, useRouter } from "next/navigation";

import { Button, FieldError, FieldSuccess, HiddenField, Message, MessageThread, RowMeta, TextField } from "@/components/ui";

import { ActionDialog } from "../_components/action-dialog";
import { openAgentChat, setAgentBetaStep, type AgentChatState, type AgentControlState } from "./actions";
import { AGENT_REASON } from "./agent-switch-form";

/**
 * One audited admin setting on the agent page (the spend caps): hidden
 * inputs, its fields, a reason, and a grey submit. Runs in a transition so a step-up redirect lands
 * in Next's boundary, then refreshes the page to show the new state.
 */
export function AgentActionForm({
  action,
  id,
  hidden,
  fields,
  submitLabel,
  pendingLabel,
}: {
  action: (previous: AgentControlState, data: FormData) => Promise<AgentControlState>;
  id: string;
  hidden: Record<string, string>;
  fields?: ReactNode;
  submitLabel: string;
  pendingLabel: string;
}) {
  const [state, setState] = useState<AgentControlState>(null);
  const [pending, setPending] = useState(false);
  const submitting = useRef(false);
  const router = useRouter();
  const [, startTransition] = useTransition();

  return (
    <form
      className="grid gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        if (submitting.current) return;
        const data = new FormData(event.currentTarget);
        submitting.current = true;
        setPending(true);
        setState(null);
        startTransition(async () => {
          try {
            const result = await action(null, data);
            setState(result);
            if (result?.ok) router.refresh();
          } catch (error) {
            unstable_rethrow(error);
            setState({ error: "Couldn't confirm the change. Reload to see the current state." });
          } finally {
            submitting.current = false;
            setPending(false);
          }
        });
      }}
    >
      {Object.entries(hidden).map(([name, value]) => (
        <HiddenField key={name} name={name} value={value} />
      ))}
      {fields}
      <TextField id={`${id}-reason`} name="reason" label="Reason" hint="Goes in the audit log." required maxLength={1000} disabled={pending} />
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" loading={pending} pendingLabel={pendingLabel}>
          {submitLabel}
        </Button>
        {state?.error && <FieldError as="span">{state.error}</FieldError>}
        {state?.ok && <FieldSuccess as="span" className="!block" role="status">{state.ok}</FieldSuccess>}
      </div>
    </form>
  );
}

/** A beta step opened or closed, confirmed with a reason (Tuner 7.3b). */
export function AgentStepDialog({ step, label, open }: { step: string; label: string; open: boolean }) {
  return (
    <ActionDialog
      action={setAgentBetaStep}
      title={open ? `Close ${label}` : `Open ${label}`}
      trigger={open ? "Close" : "Open"}
      hidden={{ step, open: String(!open) }}
      confirmNote={
        open
          ? "Hides this step's controls from every member. Offers and orders already made stay exactly as they are."
          : "Shows this step's controls to every member, where AGENTS_BETA is on. Whether the agent acts is still the kill switches' call."
      }
      fields={[AGENT_REASON]}
      submitLabel={open ? "Close" : "Open"}
    />
  );
}

type ChatMessages = NonNullable<NonNullable<AgentChatState>["messages"]>;

/**
 * Opening a member's agent chat: only for an abuse report or a dispute, with
 * the case named and a reason, confirmed in a dialog. The database audits
 * the opening first; the chat then shows here.
 */
export function AgentChatGate({ member }: { member: string }) {
  const [messages, setMessages] = useState<ChatMessages | null>(null);

  if (messages) {
    return messages.length ? (
      <MessageThread>
        {messages.map((message) => (
          <Message key={message.id} me={message.role === "member"} who={message.role === "member" ? "Member" : "Agent"} when={message.created_at} body={message.body} />
        ))}
      </MessageThread>
    ) : (
      <RowMeta>Opened and audited. This member has no agent chat.</RowMeta>
    );
  }

  return (
    <ActionDialog
      action={async (_previous, data) => {
        const result = await openAgentChat(null, data);
        if (result?.messages) {
          setMessages(result.messages);
          return { ok: "Opened and audited." };
        }
        return { error: result?.error ?? "Couldn't open the chat." };
      }}
      cannotUndo
      title="Open this member's agent chat"
      trigger="Open the chat"
      hidden={{ member }}
      confirmNote="Only for an abuse report or a dispute this member is part of. The opening is recorded in the audit log before a line is shown."
      fields={[
        {
          kind: "select",
          name: "case_kind",
          label: "For",
          options: [
            { value: "report", label: "An abuse report" },
            { value: "dispute", label: "A dispute (the order's id)" },
          ],
        },
        { kind: "text", name: "case_id", label: "Case id", hint: "The report id, or the disputed order's id." },
        AGENT_REASON,
      ]}
      submitLabel="Open the chat"
    />
  );
}
