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

export const Plain: Example = {
  name: "Inside a block, with no rule",
  render: () => (
    <Block className="max-w-[480px]">
      <TileHead label="Buyer protection" />
      <p>Covered: the item never arrives, arrives damaged, or is significantly not as described.</p>
      <Note plain>
        Report a problem within 3 days of delivery and the seller has 2 business days to respond before DRVN can step in.
      </Note>
    </Block>
  ),
};
