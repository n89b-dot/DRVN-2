import { Button, EmptyState, Icon } from "@/components/ui";

import { LONG_CAR_NAME } from "./fixtures";
import type { Example, ExampleMeta } from "./types";

export default { title: "Notes and loading/EmptyState", component: EmptyState } satisfies ExampleMeta;

export const Default: Example = {
  name: "Nothing for sale",
  render: () => (
    <EmptyState mark="⌕" title="Nothing for sale right now">
      Parts listed off these cars show up here.
    </EmptyState>
  ),
};

export const WithAction: Example = {
  name: "With an icon and an action",
  render: () => (
    <EmptyState
      mark={<Icon name="cart" className="h-5 w-5" />}
      title="Nothing in the cart"
      action={<Button variant="ghost">Browse the Marketplace</Button>}
    >
      Parts you add stay here until you check out.
    </EmptyState>
  ),
};

export const LongName: Example = {
  name: "A long car name",
  render: () => (
    <div className="max-w-[360px]">
      <EmptyState mark="?" title={`Nothing listed off the ${LONG_CAR_NAME} yet`}>
        When the owner lists a part from this car, it appears here.
      </EmptyState>
    </div>
  ),
};

export const TitleOnly: Example = {
  name: "Title only",
  render: () => <EmptyState title="No questions yet" />,
};

export const Hero: Example = {
  name: "The page's whole content",
  render: () => (
    <EmptyState hero mark="+" title="Your car goes here">
      Add the car you&apos;re building. Photos, the mod list and every part you sell off it live on one build page.
    </EmptyState>
  ),
};
