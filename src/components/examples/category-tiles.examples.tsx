import { CategoryTiles } from "@/components/commerce";

import type { Example, ExampleMeta } from "./types";

export default { title: "Moving around/CategoryTiles", component: CategoryTiles } satisfies ExampleMeta;

export const Large: Example = {
  name: "Large: a photographed part on each shape (the front door)",
  render: () => (
    <div className="max-w-[560px]">
      <CategoryTiles size="large" label="Shop by category" />
    </div>
  ),
};

export const Plain: Example = {
  name: "Plain: the shapes alone",
  render: () => <CategoryTiles label="Categories" />,
};

export const Block: Example = {
  name: "Block: the Marketplace's front, with a category that has nothing for the car",
  render: () => <CategoryTiles size="block" label="Categories" unavailable={["interior-lighting"]} />,
};
