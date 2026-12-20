import { ButtonLink, PageFrame, PageProblem, SuggestingSearchField } from "@/components/ui";

export const metadata = { title: "Not found - DRVN" };

/** The public pages' 404 (a part, a car, a profile): keeps the shell, says
 *  there is nothing here, and offers the search (on a phone; wider, the bar
 *  has it) and Shop parts (Tuner 7.3f). */
export default function DiscoverNotFound() {
  return (
    <PageFrame className="pb-16">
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
        That part, car or profile isn&apos;t here: it may have sold or been taken down. Search for the part you were after.
      </PageProblem>
    </PageFrame>
  );
}

