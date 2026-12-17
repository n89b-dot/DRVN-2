"use client";

import { ActionDialog, type ActionField } from "../_components/action-dialog";

import { setAgentControl } from "./actions";
import { AGENT_SWITCH_SCOPES, switchLabel, type AgentSwitchScope } from "./switches";

/** Every agent change takes a reason, up to 1000 characters, for the audit log. */
export const AGENT_REASON: ActionField = { kind: "reason", label: "Reason — goes in the audit log", placeholder: "Why", maxLength: 1000 };

const ALREADY_MADE = "Offers and orders already made stay exactly as they are.";

/** "Every agent" → "every agent"; "Seller side" → "the seller side"; "One listing" → "one listing". */
function named(scope: string): string {
  const label = switchLabel(scope);
  const lower = label.charAt(0).toLowerCase() + label.slice(1);
  return scope === "seller" || scope === "buyer" ? `the ${lower}` : lower;
}

/**
 * One switch, confirmed: a global switch pauses or lifts in place; "add"
 * picks a targeted scope and an id. Each opens a dialog that asks for a
 * reason; the database records it before anything changes.
 */
export function AgentSwitchForm({ scope, subject, on, add = false }: { scope?: AgentSwitchScope; subject?: string; on: boolean; add?: boolean }) {
  if (add) {
    return (
      <ActionDialog
        action={setAgentControl}
        title="Pause one member, mandate, listing or account"
        trigger="Pause one…"
        hidden={{ on: "true" }}
        confirmNote={`Stops the agent there at once. ${ALREADY_MADE}`}
        fields={[
          {
            kind: "select",
            name: "scope",
            label: "Pause",
            options: AGENT_SWITCH_SCOPES.filter((item) => !["all", "buyer", "seller"].includes(item.scope)).map((item) => ({
              value: item.scope,
              label: item.label,
            })),
          },
          { kind: "text", name: "subject", label: "Id", hint: "The member, mandate or listing id." },
          AGENT_REASON,
        ]}
        submitLabel="Pause"
      />
    );
  }
  const what = AGENT_SWITCH_SCOPES.find((item) => item.scope === scope);
  return (
    <ActionDialog
      action={setAgentControl}
      title={on ? `Pause ${named(scope ?? "all")}` : `Lift the pause on ${named(scope ?? "all")}`}
      trigger={on ? "Pause" : "Lift"}
      hidden={{ on: String(on), scope: scope ?? "all", ...(subject ? { subject } : {}) }}
      confirmNote={
        on
          ? `${what?.stops ?? ""} ${ALREADY_MADE}`.trim()
          : "The agent can act again here, unless another switch still pauses it. Before lifting, run the outbox reconcile once (runbook §13c)."
      }
      fields={[AGENT_REASON]}
      submitLabel={on ? "Pause" : "Lift"}
    />
  );
}
