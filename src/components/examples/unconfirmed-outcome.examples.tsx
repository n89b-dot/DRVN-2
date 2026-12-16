import { UnconfirmedOutcome } from "@/components/ui";

import type { Example, ExampleMeta } from "./types";

export default { title: "Notes and loading/UnconfirmedOutcome", component: UnconfirmedOutcome } satisfies ExampleMeta;

export const Default: Example = {
  name: "A shipping label",
  render: () => (
    <UnconfirmedOutcome>
      Couldn&rsquo;t confirm whether the label was bought. Reload before trying again.
    </UnconfirmedOutcome>
  ),
};

export const Refund: Example = {
  name: "A refund, on a phone",
  render: () => (
    <div className="max-w-[320px]">
      <UnconfirmedOutcome>
        Couldn&rsquo;t confirm the $1,895.00 refund to Marisol Reyes. Reload to see whether it went through.
      </UnconfirmedOutcome>
    </div>
  ),
};
