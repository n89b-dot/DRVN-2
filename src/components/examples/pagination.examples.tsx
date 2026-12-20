import { Pagination } from "@/components/ui";

import type { Example, ExampleMeta } from "./types";

export default { title: "Moving around/Pagination", component: Pagination } satisfies ExampleMeta;

const hrefFor = (page: number) => (page <= 1 ? "#parts" : `#parts-page-${page}`);

export const Default: Example = {
  name: "A middle page: back and on",
  render: () => <Pagination page={2} hasMore hrefFor={hrefFor} label="Parts" />,
};

export const FirstPage: Example = {
  name: "The first page: on only",
  render: () => <Pagination page={1} hasMore hrefFor={hrefFor} label="Parts" />,
};

export const LastPage: Example = {
  name: "The last page: back only",
  render: () => <Pagination page={4} hasMore={false} hrefFor={hrefFor} label="Parts" />,
};

export const Status: Example = {
  name: "The range shown in the middle",
  render: () => <Pagination page={1} hasMore hrefFor={hrefFor} label="Parts" status="Showing 1–24" />,
};
