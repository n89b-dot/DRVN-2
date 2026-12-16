import { LinkedTitle } from "@/components/ui";

import { LONG_CAR_NAME } from "./fixtures";
import type { Example, ExampleMeta } from "./types";

export default { title: "Facts and states/LinkedTitle", component: LinkedTitle } satisfies ExampleMeta;

export const Default: Example = {
  name: "A section title that opens a page",
  render: () => <LinkedTitle href="/marketplace" label="Parts for your 2019 Volkswagen Golf R" />,
};

export const LongTitle: Example = {
  name: "A long car name on a phone",
  render: () => (
    <div className="max-w-[320px]">
      <LinkedTitle href="/marketplace" label={`Parts for your ${LONG_CAR_NAME}`} />
    </div>
  ),
};
