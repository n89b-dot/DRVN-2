import { SortDropdown } from "@/components/ui";

import type { Example, ExampleMeta } from "./types";

export default { title: "Moving around/SortDropdown", component: SortDropdown } satisfies ExampleMeta;

export const SavedParts: Example = {
  name: "Saved parts",
  render: () => (
    <SortDropdown
      value="newest"
      options={[
        { value: "newest", label: "Newest", href: "/saved" },
        { value: "price", label: "Price: low to high", href: "/saved?sort=price" },
      ]}
    />
  ),
};

export const MyListings: Example = {
  name: "My listings, a later order chosen",
  render: () => (
    <SortDropdown
      value="watch"
      busyLabel="Updating your listings…"
      options={[
        { value: "top_offer", label: "Top offer", href: "/listings" },
        { value: "views", label: "Views", href: "/listings?sort=views" },
        { value: "watch", label: "Watching", href: "/listings?sort=watch" },
        { value: "asking", label: "Asking", href: "/listings?sort=asking" },
      ]}
    />
  ),
};
