import { ButtonLink, PageFrame, PageHead, SuggestingSearchField } from "@/components/ui";

export const metadata = { title: "Not found - DRVN" };

/** Discovery-scoped 404: keeps the shell, leads with search, then the
 *  Marketplace — the same designed page as the root 404, not the dashed
 *  empty plate (that recipe is for empty collections inside a page). */
export default function DiscoverNotFound() {
  return (
    <PageFrame className="pb-16">
      <PageHead
        eyebrow="404"
        title="Nothing at this address."
        sub="This car, part or profile isn't around — it may have sold, been taken down, or never existed. Search for what you were after."
      >
        <div className="notfound__actions">
          <form action="/marketplace" role="search" data-parts-search className="notfound__search">
            <SuggestingSearchField label="Search parts" placeholder="Search parts" endpoint="/api/search/suggest" />
          </form>
          <div className="flex flex-wrap gap-3">
            <ButtonLink href="/marketplace" variant="live">Shop parts</ButtonLink>
          </div>
        </div>
      </PageHead>
    </PageFrame>
  );
}
