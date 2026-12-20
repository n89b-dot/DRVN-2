import { Button, ButtonLink, PageProblem } from "@/components/ui";

import type { Example, ExampleMeta } from "./types";

export default { title: "Notes and loading/PageProblem", component: PageProblem } satisfies ExampleMeta;

export const Default: Example = {
  name: "A page that didn't load",
  render: () => (
    <PageProblem
      alert
      eyebrow="Something failed"
      statement={
        <>
          This page <strong>didn&apos;t load.</strong>
        </>
      }
      reference="4F2A9C1E"
      action={<Button variant="live">Try again</Button>}
    >
      A read failed on our side, so nothing is shown rather than something that might be wrong. It&apos;s been logged, and trying again usually sorts it.
    </PageProblem>
  ),
};

export const NotFound: Example = {
  name: "Nothing at this address",
  render: () => (
    <PageProblem
      eyebrow="404"
      statement={
        <>
          <strong>Nothing</strong> at this address.
        </>
      }
      action={
        <ButtonLink href="#marketplace" variant="live">
          Shop parts
        </ButtonLink>
      }
    >
      That page doesn&apos;t exist, or the part on it was taken down. Search for the part you were after.
    </PageProblem>
  ),
};

export const Boxed: Example = {
  name: "The console's, boxed",
  render: () => (
    <PageProblem
      boxed
      alert
      eyebrow="Disputes"
      statement={
        <>
          This page <strong>couldn&apos;t be loaded.</strong>
        </>
      }
      reference="4F2A9C1E"
      action={<Button variant="live">Try again</Button>}
    >
      A read failed, so nothing here is shown rather than a figure that might be wrong. It&apos;s been logged.
    </PageProblem>
  ),
};
