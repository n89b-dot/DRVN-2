import { DealCard } from "@/components/commerce";
import { ButtonLink } from "@/components/ui";

import { LISTINGS } from "./fixtures";
import type { Example, ExampleMeta } from "./types";

export default { title: "Buying and selling/DealCard", component: DealCard } satisfies ExampleMeta;

export const Default: Example = {
  name: "Your move, and nothing to do",
  render: () => (
    <div className="grid max-w-[460px] gap-3">
      <DealCard
        href="#order-seats"
        title={LISTINGS.seats.title}
        image={LISTINGS.seats.cover_url}
        eyebrow="Selling · Paid"
        amount="$950.00"
        tone="move"
        action={<ButtonLink href="#ship">Mark shipped</ButtonLink>}
      />
      <DealCard
        href="#order-exhaust"
        title={LISTINGS.exhaust.title}
        image={LISTINGS.exhaust.cover_url}
        eyebrow="Buying · On its way"
        amount="$1,800.00"
        action={
          <ButtonLink href="#track" variant="ghost">
            Track
          </ButtonLink>
        }
      />
    </div>
  ),
};

export const NoPhoto: Example = {
  name: "A long title, no photo, no action",
  render: () => (
    <div className="max-w-[360px]">
      <DealCard href="#offer-intake" title={LISTINGS.intake.title} eyebrow="Selling · Offer open" amount="$720.00" />
    </div>
  ),
};
