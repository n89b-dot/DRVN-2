import { SkeletonPage } from "@/components/ui";

import type { Example, ExampleMeta } from "./types";

export default {
  title: "Notes and loading/SkeletonPage",
  component: SkeletonPage,
  parameters: { layout: "fullscreen" },
} satisfies ExampleMeta;

export const Default: Example = {
  name: "A list",
  render: () => <SkeletonPage label="Loading your orders" />,
};

export const Order: Example = {
  name: "An order",
  render: () => <SkeletonPage label="Loading your order" shape="order" />,
};

export const Cards: Example = {
  name: "Cars, three across",
  render: () => <SkeletonPage label="Loading your garage" shape="cards" />,
};

export const Profile: Example = {
  name: "A profile",
  render: () => <SkeletonPage label="Loading the profile" shape="profile" />,
};

export const Form: Example = {
  name: "A form",
  render: () => <SkeletonPage label="Loading the form" shape="form" />,
};
