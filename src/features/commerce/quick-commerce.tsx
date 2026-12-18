"use client";

import { useState, useTransition } from "react";

import { Icon } from "@/components/ui/icons";
import { Toast } from "@/components/ui/toast";
import { Pressable } from "@/components/ui";

import { addToCart, type CommerceState } from "./actions";

/**
 * Add to cart on a part card (PRD M-14; the card has no Buy now). It uses
 * the same `addToCart` server action as the part page, so every rule (no
 * inactive part, not your own) lives in one place. Adds in place; once the
 * part is in the cart it links to the cart. `type="button"` and outside the
 * card's title link, so pressing it never opens the part.
 *
 * A failure is said where anyone sees it, on a phone too: in a toast, read
 * out by a screen reader, with the button left to try again and named for
 * it. The button's tip, which needs a hover or a keyboard, is not enough.
 */
export function ListingCartButton({ listingId, title }: { listingId: string; title: string }) {
  const [pending, start] = useTransition();
  const [state, setState] = useState<CommerceState | null>(null);
  // Each try's failure is a new toast, so the same words can be said again.
  const [attempt, setAttempt] = useState(0);

  function run() {
    setAttempt((n) => n + 1);
    start(async () => {
      const fd = new FormData();
      fd.set("listing_id", listingId);
      try {
        setState(await addToCart(fd));
      } catch {
        setState({ error: "Couldn't add that just now — try again." });
      }
    });
  }

  // Said aloud from a region that is there before it is filled: one put in
  // already filled may not be heard.
  const said = (
    <span className="sr-only" role="status">
      {state?.ok ? "Added to cart" : ""}
    </span>
  );
  if (state?.ok) {
    return (
      <>
        {/* First in both, so it stays the same region as the button turns. */}
        {said}
        <a href="/cart" className="cartbtn" aria-label={`In cart — view cart (${title})`} data-tip="In cart">
          {/* Tick (DESIGN.md, Movement): added, said on the button pressed. */}
          <Icon name="check" className="tick cartbtn__ico" />
        </a>
      </>
    );
  }
  const failed = !pending && state?.error ? state.error : null;
  return (
    <>
      {said}
      <Pressable
        type="button"
        disabled={pending}
        onClick={run}
        className="cartbtn"
        aria-label={failed ? `Couldn't add ${title} — try again` : `Add to cart — ${title}`}
        data-tip={failed ?? "Add to cart"}
      >
        <Icon name="cart" className="cartbtn__ico" />
      </Pressable>
      {failed && <Toast key={attempt} message={failed} />}
    </>
  );
}
