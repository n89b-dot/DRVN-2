import { Badge, ButtonLink, TileHead } from "@/components/ui";

import { LONG_CAR_NAME } from "./fixtures";
import type { Example, ExampleMeta } from "./types";

export default { title: "Page frame/TileHead", component: TileHead } satisfies ExampleMeta;

export const Default: Example = {
  name: "Label only",
  render: () => <TileHead label="Buyer protection" />,
};

export const WithBadge: Example = {
  name: "With a state on the right",
  render: () => <TileHead label="Your offer" end={<Badge tone="live">Waiting on the seller</Badge>} />,
};

export const WithLink: Example = {
  name: "A long car name, with a link on the right",
  render: () => (
    <div className="max-w-[320px]">
      <TileHead
        label={`Parts from the ${LONG_CAR_NAME}`}
        end={
          <ButtonLink variant="quiet" href="/garage">
            Edit
          </ButtonLink>
        }
      />
    </div>
  ),
};

export const AsHeading: Example = {
  name: "A section heading a screen reader moves between (h2), looking the same",
  render: () => <TileHead as="h2" label="Taken off, not listed" />,
};

export const Item: Example = {
  name: "Naming one part, not a section",
  render: () => <TileHead names="item" label="Akrapovič Slip-On Line titanium exhaust" />,
};
