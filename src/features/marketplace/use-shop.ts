"use client";

import { useRouter } from "next/navigation";
import { useOptimistic, useTransition } from "react";

import { askNarrow } from "@/components/ui/narrow";
import { isFront, listHref, marketplaceHref, normalizeMarketplaceState, type ListingFilters } from "@/lib/marketplace/state";

export type GoTo = (changes: ListingFilters, options?: { replace?: boolean }) => void;

/**
 * Changing what the Marketplace shows. Every state is an address, so a change
 * is a navigation; `shown` is what was just pressed, at once, while the parts
 * for it load. `onFront` lets a change of car stay on the front, where
 * anywhere else no filters at all is still the list (`listHref`).
 */
export function useShop(filters: ListingFilters, { onFront = false }: { onFront?: boolean } = {}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [shown, setShown] = useOptimistic(filters);
  const next = (changes: ListingFilters) => normalizeMarketplaceState({ ...shown, page: undefined, ...changes });
  const hrefFor = (changes: ListingFilters) => {
    const to = next(changes);
    return onFront && isFront(to) ? marketplaceHref(to) : listHref(to);
  };
  const go: GoTo = (changes, { replace = false } = {}) => {
    const href = hrefFor(changes);
    askNarrow(href);
    startTransition(() => {
      setShown(next(changes));
      router[replace ? "replace" : "push"](href, { scroll: false });
    });
    // Changed from far down the parts: the new ones start from their top.
    const parts = document.getElementById("parts");
    if (parts && parts.getBoundingClientRect().top < 0) parts.scrollIntoView();
  };
  return { shown, pending, go, hrefFor };
}
