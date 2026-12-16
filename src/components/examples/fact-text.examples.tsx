import { FactText } from "@/components/ui";

import { LONG_CAR_NAME } from "./fixtures";
import type { Example, ExampleMeta } from "./types";

export default { title: "Facts and states/FactText", component: FactText } satisfies ExampleMeta;

export const Default: Example = {
  name: "Facts at reading size",
  render: () => (
    <div className="grid max-w-[480px] gap-2">
      <FactText as="p">
        Free shipping · <b>$1,895.00 item + shipping</b>
      </FactText>
      <FactText as="p">
        Off a <b>{LONG_CAR_NAME}</b>
      </FactText>
    </div>
  ),
};

export const Giant: Example = {
  name: "The one big figure a page leads with",
  render: () => (
    <FactText as="p" size="giant">
      $1,895.00
    </FactText>
  ),
};
