"use client";

import { useState } from "react";

import { FilterPopover, Icon, OptionList } from "@/components/ui";

import { LONG_CAR_NAME } from "./fixtures";
import type { Example, ExampleMeta } from "./types";

export default { title: "Moving around/FilterPopover", component: FilterPopover } satisfies ExampleMeta;

const BRANDS = ["Akrapovič", "Brembo", "KW", "Öhlins"].map((name) => ({ value: name, label: name }));

function Brand({ start }: { start: string }) {
  const [brand, setBrand] = useState(start);
  return (
    <FilterPopover name="Brand" width="s" value={brand || undefined} clear={brand ? { href: "#any-brand", label: "Clear brand", onClear: () => setBrand("") } : undefined}>
      {({ close }) => <OptionList label="Brand" options={BRANDS} value={brand} onChoose={(name) => { setBrand(name); close(); }} />}
    </FilterPopover>
  );
}

export const Default: Example = { name: "Nothing chosen: the filter's name", render: () => <Brand start="" /> };

export const Chosen: Example = { name: "Chosen: what was chosen, and a × that lets it go", render: () => <Brand start="Brembo" /> };

export const LongCarName: Example = {
  name: "A long car name on a phone",
  render: () => (
    <div className="flex max-w-[328px]">
      <FilterPopover name="Select your car" valueFor="Car" value={LONG_CAR_NAME} icon={<Icon name="garage" className="h-5 w-5 shrink-0" />} clear={{ href: "#any-car", label: "Clear the car" }}>
        {() => <p>The cars to choose from.</p>}
      </FilterPopover>
    </div>
  ),
};

export const KeepsItsName: Example = {
  name: "Chosen, keeping its name (the phone's Filters)",
  render: () => (
    <FilterPopover name="Filters" chosen chevron={false} icon={<Icon name="filter" className="h-5 w-5 shrink-0" />}>
      {() => <p>Every filter, one under another.</p>}
    </FilterPopover>
  ),
};
