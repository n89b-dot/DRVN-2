import { CategoryShape, SectionLabel } from "@/components/ui";
import { CATEGORIES } from "@/lib/marketplace/taxonomy";

import type { Example, ExampleMeta } from "./types";

export default { title: "Buying and selling/CategoryShape", component: CategoryShape } satisfies ExampleMeta;

export const Default: Example = {
  name: "The six shapes, each beside its category's name",
  render: () => (
    <div className="grid grid-cols-2 gap-6 sm:grid-cols-3">
      {CATEGORIES.map((category) => (
        <div key={category.slug} className="flex items-center gap-3">
          <CategoryShape category={category.slug} />
          <span>{category.label}</span>
        </div>
      ))}
    </div>
  ),
};

export const Large: Example = {
  name: "Large, the colour of the words: chosen is black, the rest grey",
  render: () => (
    <div className="flex flex-wrap gap-6">
      {CATEGORIES.map((category, i) => (
        <span key={category.slug} className={i === 2 ? "text-ink" : "text-ink-3"}>
          <CategoryShape category={category.slug} label={category.label} className="h-16 w-16" />
        </span>
      ))}
    </div>
  ),
};

export const Nothing: Example = {
  name: "A category with no shape: it draws nothing",
  render: () => (
    <div className="grid gap-2">
      <SectionLabel as="p">A category with no shape draws nothing below this line.</SectionLabel>
      <CategoryShape category="not-a-category" />
    </div>
  ),
};
