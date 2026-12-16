import { Button, PageHead, PageSub } from "@/components/ui";

import type { Example, ExampleMeta } from "./types";

export default { title: "Page frame/PageSub", component: PageSub } satisfies ExampleMeta;

export const Default: Example = {
  name: "A head that lays itself out",
  render: () => (
    <PageHead task>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h1>Your garage</h1>
        <Button variant="ghost">Add a car</Button>
      </div>
      <PageSub keep>Two offers waiting on parts off your cars.</PageSub>
    </PageHead>
  ),
};
