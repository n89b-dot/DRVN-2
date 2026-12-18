import { CategoryShapeRow, Panel } from "@/components/ui";

import type { Example, ExampleMeta } from "./types";

export default { title: "Buying and selling/CategoryShapeRow", component: CategoryShapeRow } satisfies ExampleMeta;

export const Default: Example = {
  name: "The six shapes as one mark",
  render: () => <CategoryShapeRow />,
};

export const Chosen: Example = {
  name: "A category chosen: the others step back",
  render: () => <CategoryShapeRow chosen="engine" />,
};

export const InPanel: Example = {
  name: "Revealed at the end of a list, in the panel",
  render: () => (
    <Panel>
      <CategoryShapeRow chosen="performance" reveal />
    </Panel>
  ),
};
