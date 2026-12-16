import { Block, ObjectRow, RowList, TileHead } from "@/components/ui";

import { LISTINGS, PHOTO } from "./fixtures";
import type { Example, ExampleMeta } from "./types";

export default { title: "Cards and rows/RowList", component: RowList } satisfies ExampleMeta;

export const Default: Example = {
  name: "Rows ruled one under the other in a block",
  render: () => (
    <Block className="max-w-[640px]">
      <TileHead label="Your orders" />
      <RowList>
        <ObjectRow
          media={{ src: PHOTO.exhaust, alt: LISTINGS.exhaust.title }}
          title={LISTINGS.exhaust.title}
          meta="Paid · ship by Friday"
        />
        <ObjectRow media={{ src: undefined, alt: LISTINGS.intake.title }} title={LISTINGS.intake.title} meta="Delivered" />
      </RowList>
    </Block>
  ),
};
