import { FilterLink, ScrollActiveIntoView } from "@/components/ui";

import type { Example, ExampleMeta } from "./types";

/**
 * ScrollActiveIntoView draws nothing visible: dropped into a row that scrolls
 * sideways, it scrolls that row on arrival so the chosen item is in view.
 */
export default { title: "Moving around/ScrollActiveIntoView", component: ScrollActiveIntoView } satisfies ExampleMeta;

const CATEGORIES = ["All parts", "Exhaust", "Intake", "Suspension", "Brakes", "Wheels", "Seats", "Interior", "Lighting"];

function Row({ selected, withHelper }: { selected: string; withHelper: boolean }) {
  return (
    <div className="flex max-w-[280px] gap-2 overflow-x-auto pb-2 [&>*]:shrink-0">
      {CATEGORIES.map((category) => (
        <FilterLink key={category} href={`#${category.toLowerCase().replace(/\s+/g, "-")}`} selected={category === selected}>
          {category}
        </FilterLink>
      ))}
      {withHelper ? <ScrollActiveIntoView /> : null}
    </div>
  );
}

export const Default: Example = {
  name: "The chosen category, Lighting, is scrolled into view",
  render: () => <Row selected="Lighting" withHelper />,
};

export const Without: Example = {
  name: "The same row without it: Lighting starts off the edge",
  render: () => <Row selected="Lighting" withHelper={false} />,
};
