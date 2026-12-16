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
 */
export function ListingCartButton({ listingId, title }: { listingId: string; title: string }) {
  const [pending, start] = useTransition();
  const [state, setState] = useState<CommerceState | null>(null);

  function run() {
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

  if (state?.ok) {
    return (
      <a href="/cart" className="cartbtn" aria-label={`In cart — view cart (${title})`} data-tip="In cart">
        <Icon name="cart" className="cartbtn__ico" />
        <Toast message="Added to cart ✓" />
      </a>
    );
  }
  return (
    <Pressable type="button" disabled={pending} onClick={run} className="cartbtn" aria-label={`Add to cart — ${title}`} data-tip={state?.error ?? "Add to cart"}>
      <Icon name="cart" className="cartbtn__ico" />
    </Pressable>
  );
}
