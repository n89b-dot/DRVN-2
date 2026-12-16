import { Icon, Pressable } from "@/components/ui";

import type { Example, ExampleMeta } from "./types";

export default { title: "Actions/Pressable", component: Pressable } satisfies ExampleMeta;

export const Default: Example = {
  name: "An icon to press, named for a screen reader",
  render: () => (
    <Pressable aria-label="Save Akrapovič Slip-On Line titanium exhaust" className="inline-flex h-10 w-10 items-center justify-center">
      <Icon name="heart" className="h-5 w-5" />
    </Pressable>
  ),
};

export const PressFeedback: Example = {
  name: "With the press movement",
  render: () => (
    <Pressable pressFeedback aria-label="Add to cart" className="inline-flex h-10 w-10 items-center justify-center">
      <Icon name="cart" className="h-5 w-5" />
    </Pressable>
  ),
};
