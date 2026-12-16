import { Rv } from "@/components/livesheet";
import { MotionPolicy, PageHead } from "@/components/ui";

import type { Example, ExampleMeta } from "./types";

/**
 * MotionPolicy draws nothing of its own: it is the one provider in the root
 * layout that makes every Motion animation follow the reader's "reduce
 * motion" setting. The docs page already sits inside it; this example only
 * shows what it wraps.
 */
export default { title: "Page frame/MotionPolicy", component: MotionPolicy } satisfies ExampleMeta;

export const Default: Example = {
  name: "Wrapping a page: what moves inside it follows the reader's reduce-motion setting",
  render: () => (
    <MotionPolicy>
      <Rv>
        <PageHead eyebrow="Marketplace" title="Used parts off modified cars" sub="With reduce motion on, this arrives without sliding in." />
      </Rv>
    </MotionPolicy>
  ),
};
