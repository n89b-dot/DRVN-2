import { CategoryIcon } from "@/components/ui";
import { CATEGORIES } from "@/lib/marketplace/taxonomy";

import type { Example, ExampleMeta } from "./types";

export default { title: "Buying and selling/CategoryIcon", component: CategoryIcon } satisfies ExampleMeta;

export const Default: Example = {
  name: "Every category mark, with its name",
  render: () => (
    <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
      {CATEGORIES.map((category) => (
        <div key={category.slug} className="flex items-center gap-2">
          <CategoryIcon name={category.icon} />
          <span>{category.label}</span>
        </div>
      ))}
    </div>
  ),
};

export const Sizes: Example = {
  name: "Sized by the caller: 16, 24 and 40",
  render: () => (
    <div className="flex items-center gap-4">
      <CategoryIcon name="wheel" className="h-4 w-4" />
      <CategoryIcon name="wheel" />
      <CategoryIcon name="wheel" className="h-10 w-10" />
    </div>
  ),
};
