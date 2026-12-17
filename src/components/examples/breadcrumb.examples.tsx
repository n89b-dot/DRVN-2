import { Breadcrumb } from "@/components/ui";

import type { Example, ExampleMeta } from "./types";

export default { title: "Moving around/Breadcrumb", component: Breadcrumb } satisfies ExampleMeta;

export const Default: Example = {
  name: "A part in its category",
  render: () => (
    <Breadcrumb
      crumbs={[
        { href: "/marketplace", label: "Marketplace" },
        { href: "/marketplace/performance", label: "Performance" },
      ]}
    />
  ),
};

export const Back: Example = {
  name: "Back to the results it was opened from",
  render: () => <Breadcrumb label="Return to results" back crumbs={[{ href: "/marketplace?q=exhaust", label: "Back to results" }]} />,
};

export const Quiet: Example = {
  name: "The way back up, above a title that says where you are",
  render: () => (
    <Breadcrumb
      quiet
      label="Back up"
      crumbs={[
        { href: "/marketplace", label: "Marketplace" },
        { href: "/marketplace/performance", label: "Performance" },
      ]}
    />
  ),
};

export const Here: Example = {
  name: "The way back, then where you are",
  render: () => <Breadcrumb label="Back to My listings" crumbs={[{ href: "/listings", label: "My listings" }]} here="edit" />,
};
