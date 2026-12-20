import { Suspense } from "react";

import {
  ButtonLink,
  LivesheetBar,
  PageFrame,
  PageProblem,
  SuggestingSearchField,
} from "@/components/ui";
import { cartCount as getCartCount } from "@/lib/cart";
import { loadShellCounts } from "@/lib/shell-counts";
import { getPageClient, getViewer } from "@/lib/supabase/page-context";

export const metadata = { title: "Not found - DRVN" };

/**
 * Branded 404 for any URL outside a route group. It used to render the empty
 * state alone — no bar, no logo, the box flush against the top edge — so a
 * mistyped link looked like a crashed page. It carries the same session-aware
 * bar as the legal pages, so there is always a way back in.
 */
export default async function NotFound() {
  const [supabase, user, cartCount] = await Promise.all([getPageClient(), getViewer(), getCartCount()]);
  const counts = loadShellCounts(supabase, user?.id ?? null);

  return (
    <div className="min-h-screen">
      <Suspense fallback={<LivesheetBar signedIn={Boolean(user)} cartCount={cartCount} />}>
        {counts.then((values) => <LivesheetBar signedIn={Boolean(user)} {...values} />)}
      </Suspense>
      <PageFrame as="main" className="pb-16">
        <PageProblem
          eyebrow="404"
          statement={
            <>
              <strong>Nothing</strong> at this address.
            </>
          }
          action={
            <div className="notfound__actions">
              <form action="/marketplace" role="search" data-parts-search className="notfound__search">
                <SuggestingSearchField label="Search parts" placeholder="Search parts" endpoint="/api/search/suggest" />
              </form>
              <div className="flex flex-wrap gap-3">
                <ButtonLink href="/marketplace" variant="live">
                  Shop parts
                </ButtonLink>
              </div>
            </div>
          }
        >
          That page doesn&apos;t exist, or the part on it was taken down. Search for the part you were after.
        </PageProblem>
      </PageFrame>
    </div>
  );
}
