"use client";

import { useState, useTransition } from "react";

import {
  ActionFooter,
  Badge,
  Block,
  Button,
  Radio,
  RowMeta,
  SectionLabel,
  TextLink,
  TileHead,
} from "@/components/ui";
import { AGENT_MODE_HINT, AGENT_MODE_LABEL, AGENT_MODES, type AgentMode } from "@/lib/agent/mode";

import { AGENT_MODE_SAVED, announceAgentEvent } from "@/features/agent/chat-events";

import { saveAgentMode, type AgentModeState } from "./agent-actions";

/**
 * Settings → Agent (AG-7): how far the member's one agent may go — Off,
 * Suggest, or Act within my limits. A section of the settings sheet like
 * Privacy: nothing changes until Save. Dropping below Act also stops any
 * mandate still running, and the result says so.
 */
export function AgentSection({ initialMode, running }: { initialMode: AgentMode; running: number }) {
  const [mode, setMode] = useState<AgentMode>(initialMode);
  const [result, setResult] = useState<AgentModeState>({});
  const [pending, startTransition] = useTransition();
  const willStop = mode !== "act" && running > 0;

  return (
    <Block as="section" id="agent">
      <TileHead label="Agent — how far it may go" end={<Badge>Beta</Badge>} />
      <form
        onSubmit={(event) => {
          event.preventDefault();
          const formData = new FormData(event.currentTarget);
          startTransition(async () => {
            setResult({});
            try {
              const saved = await saveAgentMode({}, formData);
              setResult(saved);
              if (saved.ok) announceAgentEvent(AGENT_MODE_SAVED);
            } catch {
              setResult({ error: "The response was interrupted. Check Agent, then try saving again." });
            }
          });
        }}
      >
        <fieldset className="field">
          <SectionLabel as="legend">Your agent</SectionLabel>
          <div className="grid gap-1" role="radiogroup" aria-label="Your agent">
            {AGENT_MODES.map((option) => (
              <Radio
                key={option}
                name="agent_mode"
                value={option}
                checked={mode === option}
                onChange={() => {
                  setMode(option);
                  setResult({});
                }}
                label={
                  <>
                    {AGENT_MODE_LABEL[option]}
                    <RowMeta as="span" className="block">{AGENT_MODE_HINT[option]}</RowMeta>
                  </>
                }
              />
            ))}
          </div>
        </fieldset>
        <p className="field__hint max-w-[62ch]">
          Limits live on each listing: a minimum and target when selling, a private max when buying. Your agent never messages
          anyone else, and you can stop it on any listing from{" "}
          <TextLink href="/agent">
            Agent
          </TextLink>
          .
        </p>
        <ActionFooter
          status={
            result.error ? { kind: "error", message: result.error } : result.ok ? { kind: "ok", message: result.ok } : null
          }
        >
          <Button type="submit" loading={pending} pendingLabel="Saving…" variant={willStop ? "destructive" : "default"}>
            {willStop ? `Save and stop ${running} running` : "Save agent setting"}
          </Button>
        </ActionFooter>
      </form>
    </Block>
  );
}
