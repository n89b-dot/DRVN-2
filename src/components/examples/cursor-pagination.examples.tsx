import { CursorPagination } from "@/components/ui";

import type { Example, ExampleMeta } from "./types";

export default { title: "Moving around/CursorPagination", component: CursorPagination } satisfies ExampleMeta;

export const Default: Example = {
  name: "Partway through: back to the newest, on to older",
  render: () => (
    <CursorPagination newestHref="#saved" olderHref="#saved-older" label="Saved parts" olderLabel="Older saves →" />
  ),
};

export const FirstPage: Example = {
  name: "The newest page: older only",
  render: () => <CursorPagination olderHref="#sellers-older" label="Sellers you follow" />,
};

export const End: Example = {
  name: "The end of the list: newest only",
  render: () => <CursorPagination newestHref="#sellers" label="Sellers you follow" />,
};
