import { KindBadge } from "@/components/ui";

import type { Example, ExampleMeta } from "./types";

export default { title: "Facts and states/KindBadge", component: KindBadge } satisfies ExampleMeta;

export const Default: Example = {
  name: "Both kinds: a build and a part for sale",
  render: () => (
    <div className="flex flex-wrap items-center gap-2">
      <KindBadge kind="car" />
      <KindBadge kind="part" />
    </div>
  ),
};
