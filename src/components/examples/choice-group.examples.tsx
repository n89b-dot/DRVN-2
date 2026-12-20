import { ChoiceGroup } from "@/components/ui";
import { GRADES } from "@/lib/marketplace/grading";
import { CATEGORIES, CONDITIONS } from "@/lib/marketplace/taxonomy";

import { LONG_CAR_NAME } from "./fixtures";
import type { Example, ExampleMeta } from "./types";

export default { title: "Forms/ChoiceGroup", component: ChoiceGroup } satisfies ExampleMeta;

export const Default: Example = {
  name: "Pills, one chosen",
  render: () => (
    <ChoiceGroup
      id="ex-choice-condition"
      name="condition"
      legend="Condition"
      options={CONDITIONS.map((c) => ({ value: c.value, label: c.label }))}
      defaultValue="used"
    />
  ),
};

export const Tiles: Example = {
  name: "Category tiles, nothing chosen yet",
  render: () => (
    <div className="max-w-[420px]">
      <ChoiceGroup
        id="ex-choice-category"
        name="category"
        legend="Category"
        look="tiles"
        options={CATEGORIES.map((c) => ({ value: c.slug, label: c.label, shape: c.slug }))}
        error="Choose a category."
      />
    </div>
  ),
};

export const Meanings: Example = {
  name: "Grades as rows, each with its meaning",
  render: () => (
    <div className="max-w-[420px]">
      <ChoiceGroup
        id="ex-choice-grade"
        name="grade"
        legend="Grade — how honest sellers price"
        look="rows"
        options={[...GRADES.map((g) => ({ value: g.value, label: g.label, meaning: g.meaning })), { value: "", label: "Not graded" }]}
        defaultValue=""
      />
    </div>
  ),
};

export const Rows: Example = {
  name: "Cars as rows, a long name, the rest folded",
  render: () => (
    <div className="max-w-[360px]">
      <ChoiceGroup
        id="ex-choice-car"
        name="source_car_id"
        legend="Source car"
        look="rows"
        fold={2}
        foldSummary={(hidden) => `${hidden} more cars`}
        options={[
          { value: "", label: "Bought spare / never fitted — no car behind it" },
          { value: "c1", label: `From my ${LONG_CAR_NAME}` },
          { value: "c2", label: "From my 2004 Honda S2000" },
          { value: "c3", label: "From my 1999 Mazda RX-7" },
          { value: "c4", label: "From my 2018 Volkswagen Golf R" },
        ]}
        defaultValue="c1"
        hint="Optional — linking a car in your garage attaches its build to the listing."
      />
    </div>
  ),
};

export const Segmented: Example = {
  name: "Segmented: a unit as one grey pill",
  render: () => (
    <ChoiceGroup
      id="ex-choice-unit"
      name="part_miles_unit"
      legend="Unit"
      look="segmented"
      options={[
        { value: "mi", label: "Miles" },
        { value: "km", label: "Kilometres" },
      ]}
      defaultValue="mi"
    />
  ),
};
