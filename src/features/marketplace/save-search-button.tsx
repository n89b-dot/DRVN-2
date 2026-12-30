"use client";

import { useEffect, useRef, useState, useTransition } from "react";

import { AuthIntentDialog, FieldError, HiddenField, Icon, Pressable, TextLink } from "@/components/ui";

import { clearActionFromAddress, takeAuthIntent } from "@/lib/auth-intent";
import { marketplaceHref } from "@/lib/marketplace/state";
import type { SavedSearchState } from "./saved-search-actions";

/**
 * The quiet `Save search` action (brief §C): appears only when the shopper
 * has actually built a state worth keeping, saves silently, and answers with
 * one toast. It never prompts, never opens a modal, and alerting is a
 * separate decision made later in Saved.
 */
export function SaveSearchButton({
  params,
  signedIn,
  resume = false,
  onCarCard = false,
}: {
  /** The current marketplace filter state (q, category, min…), empties omitted. */
  params: Record<string, string>;
  signedIn: boolean;
  /** The address says this visitor was signing in to save this search. It is
   *  saved only if this browser also remembers them pressing Save for it: a
   *  link somebody else wrote saves nothing. */
  resume?: boolean;
  /** On the front's car card, where it is the card's own button and says
   *  "Save this search". */
  onCarCard?: boolean;
}) {
  const [state, setState] = useState<SavedSearchState>({});
  const [pending, startTransition] = useTransition();

  const formRef = useRef<HTMLFormElement>(null);
  const resumed = useRef(false);
  const [askAuth, setAskAuth] = useState(false);
  const href = marketplaceHref(params);
  useEffect(() => {
    // The page may hold a copy for the phone and one for wider screens; only
    // the one on screen saves, so a search returned to is saved once.
    const form = formRef.current;
    if (!signedIn || !resume || resumed.current || !form || form.getClientRects().length === 0) return;
    resumed.current = true;
    clearActionFromAddress("save_search", href);
    if (takeAuthIntent("save_search", href)) form.requestSubmit();
  }, [signedIn, resume, href]);
  if (Object.keys(params).length === 0) return null;
  const words = onCarCard ? "Save this search" : "Save search";
  if (!signedIn) return <>{onCarCard ? <Pressable className="promo__btn" onClick={() => setAskAuth(true)}>{words}</Pressable> : <TextLink onClick={() => setAskAuth(true)} press>{words}</TextLink>}<AuthIntentDialog open={askAuth} onClose={() => setAskAuth(false)} intent="save_search" returnPath={href} /></>;

  return (
    <form ref={formRef} className="inline-flex items-center gap-2" onSubmit={event => {
      event.preventDefault();
      if (pending) return;
      const body = new URLSearchParams();
      for (const [key, value] of new FormData(event.currentTarget)) if (typeof value === "string") body.set(key, value);
      setState({});
      startTransition(async () => {
        try {
          const response = await fetch("/api/marketplace/saved-searches", { method: "POST", body, signal: AbortSignal.timeout(15000) });
          const result = await response.json() as SavedSearchState;
          setState(result.ok || result.error ? result : { error: "Couldn't save that search. Please try again." });
        } catch { setState({ error: "Couldn't confirm the save. Try again; the same search won't be saved twice." }); }
      });
    }}>
      {Object.entries(params).map(([key, value]) => (
        <HiddenField key={key} name={`p_${key}`} value={value} />
      ))}
      {onCarCard ? (
        <Pressable type="submit" className="promo__btn" disabled={pending || Boolean(state.ok)}>{pending ? "Saving…" : state.ok ? "Search saved" : words}</Pressable>
      ) : (
        <TextLink type="submit" disabled={pending || Boolean(state.ok)} press>
          {/* Tick (DESIGN.md, Movement): saved, said where it was pressed. */}
          {state.ok && <Icon name="check" className="tick" />}
          {pending ? "Saving…" : state.ok ? "Search saved" : words}
        </TextLink>
      )}
      {state.ok && (
        <span className="sr-only" role="status">
          {state.ok}
        </span>
      )}
      {state.error && (
        <FieldError as="span">{state.error}</FieldError>
      )}
    </form>
  );
}
