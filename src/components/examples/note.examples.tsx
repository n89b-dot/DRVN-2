import { Block, Note, TileHead } from "@/components/ui";

import type { Example, ExampleMeta } from "./types";

export default { title: "Notes and loading/Note", component: Note } satisfies ExampleMeta;

export const Default: Example = {
  name: "The small print under a block",
  render: () => (
    <Block className="max-w-[480px]">
      <TileHead label="What you get" />
      <p>$1,895.00 for the exhaust, shipped by the seller.</p>
      <Note>
        The fee comes off the <b>whole amount the buyer pays</b>, item and shipping together.
      </Note>
    </Block>
  ),
};
