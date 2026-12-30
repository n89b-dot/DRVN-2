"use client";

import { useState } from "react";

import { FilterButton, Ruler, SectionLabel, Statement } from "@/components/ui";

import type { Example, ExampleMeta } from "./types";

export default { title: "Moving around/Ruler", component: Ruler } satisfies ExampleMeta;

function Choices({ options, start }: { options: string[]; start: number | null }) {
  const [chosen, setChosen] = useState(start);
  return (
    <Ruler>
      <div className="flex gap-2">
        {options.map((option, i) => (
          <FilterButton key={option} pressed={chosen === i} onClick={() => setChosen(i)}>
            {option}
          </FilterButton>
        ))}
      </div>
    </Ruler>
  );
}

export const Default: Example = {
  name: "Under your cars: press one and the needle swings to it",
  render: () => <Choices options={["All parts", "2022 BMW M4 Competition", "2006 Mitsubishi Lancer Evolution IX"]} start={1} />,
};

export const LongCarName: Example = {
  name: "A long car name: the row scrolls sideways on a phone, with the ruler",
  render: () => (
    <Choices
      options={["All parts", "2019 Alfa Romeo Giulia Quadrifoglio Verde Carbon Edition", "2022 BMW M4 Competition"]}
      start={1}
    />
  ),
};

export const ShortWords: Example = {
  name: "Short words",
  render: () => <Choices options={["All", "Used", "New"]} start={0} />,
};

export const NothingChosen: Example = {
  name: "Nothing chosen: ticks and no needle",
  render: () => <Choices options={["All", "Used", "New"]} start={null} />,
};

export const Nothing: Example = {
  name: "No choices: it draws nothing",
  render: () => (
    <div className="grid gap-2">
      <SectionLabel as="p">A Ruler with no choices draws nothing below this line.</SectionLabel>
      <Ruler>{null}</Ruler>
    </div>
  ),
};

export const Sweep: Example = {
  name: "sweep: while something is read, the needle runs along the ticks and back (still in the middle with reduced movement)",
  render: () => (
    <div className="grid max-w-[560px] gap-4">
      <Statement as="p" size="xs">
        Reading <strong>facebook.com</strong>
      </Statement>
      <Ruler sweep />
    </div>
  ),
};

export const Gauge: Example = {
  name: "A gauge: where a counter sits between their offer and your asking price",
  render: () => (
    <div className="grid max-w-md gap-2">
      <Ruler at={0.6} />
      <p className="flex justify-between text-label text-ink-2">
        <span>Their offer $1,300</span>
        <span>Your asking price $1,450</span>
      </p>
    </div>
  ),
};

function Slides() {
  const [at, setAt] = useState(0.2);
  return <Ruler at={at} onSlide={(along) => { if (along !== null) setAt(along); }} />;
}

export const Slider: Example = {
  name: "at and onSlide: how far along a row is, and a slider for it (SlidingRow)",
  render: () => <Slides />,
};
