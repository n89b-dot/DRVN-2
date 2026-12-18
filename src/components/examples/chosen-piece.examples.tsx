"use client";

import { useState } from "react";

import { ChosenPiece, FilterButton, FilterGroup } from "@/components/ui";

import { LONG_CAR_NAME } from "./fixtures";
import type { Example, ExampleMeta } from "./types";

/**
 * ChosenPiece is drawn by the rows that hold a choice (FilterGroup,
 * SheetTabs, SellingNav), never placed by a page. These rows show it: press
 * another chip and the black piece slides to it; with reduced movement it is
 * a cut.
 */
export default { title: "Moving around/ChosenPiece", component: ChosenPiece } satisfies ExampleMeta;

const CARS = ["All parts", "2022 BMW M4 Competition", LONG_CAR_NAME, "Following"];

function OneOf({ options }: { options: string[] }) {
  const [chosen, setChosen] = useState(options[1]);
  return (
    <FilterGroup label="Whose parts">
      {options.map((option) => (
        <FilterButton key={option} pressed={option === chosen} onClick={() => setChosen(option)}>
          {option}
        </FilterButton>
      ))}
    </FilterGroup>
  );
}

export const Default: Example = {
  name: "One chosen: press another and the black slides to it",
  render: () => <OneOf options={CARS} />,
};

export const Wraps: Example = {
  name: "On a phone the row wraps; the piece crosses lines, a long car name wraps inside its pill",
  render: () => (
    <div className="max-w-[358px]">
      <OneOf options={CARS} />
    </div>
  ),
};
