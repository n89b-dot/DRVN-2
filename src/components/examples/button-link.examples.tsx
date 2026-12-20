import { ButtonLink } from "@/components/ui";

import type { Example, ExampleMeta } from "./types";

export default { title: "Actions/ButtonLink", component: ButtonLink } satisfies ExampleMeta;

export const Default: Example = {
  name: "Every variant, each a real link",
  render: () => (
    <div className="flex flex-wrap items-center gap-3">
      <ButtonLink variant="live" href="/sell">
        List a part
      </ButtonLink>
      <ButtonLink href="/marketplace">Browse the marketplace</ButtonLink>
      <ButtonLink variant="ghost" href="/u/kaito">
        See the seller
      </ButtonLink>
      <ButtonLink variant="quiet" href="/garage">
        Edit
      </ButtonLink>
    </div>
  ),
};

export const LongLabel: Example = {
  name: "A long label on a phone",
  render: () => (
    <div className="max-w-[320px]">
      <ButtonLink variant="ghost" href="/marketplace" className="w-full">
        See every part from the 2019 Alfa Romeo Giulia Quadrifoglio
      </ButtonLink>
    </div>
  ),
};

export const Small: Example = {
  name: "Small, as a link beside larger words",
  render: () => (
    <div className="flex flex-wrap items-center gap-3">
      <ButtonLink href="#marketplace" size="s">
        Open in Marketplace
      </ButtonLink>
      <ButtonLink href="#all" size="s" variant="ghost">
        See all parts
      </ButtonLink>
    </div>
  ),
};
