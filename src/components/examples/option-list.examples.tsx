"use client";

import { useState } from "react";

import { OptionList } from "@/components/ui";

import type { Example, ExampleMeta } from "./types";

export default { title: "Forms/OptionList", component: OptionList } satisfies ExampleMeta;

function Pick({ names, start, find }: { names: string[]; start: string; find?: string }) {
  const [value, setValue] = useState(start);
  return (
    <div className="max-w-[264px]">
      <OptionList label="Pick one" find={find} options={names.map((name) => ({ value: name, label: name }))} value={value} onChoose={setValue} />
    </div>
  );
}

export const Default: Example = {
  name: "Pick one",
  render: () => <Pick names={["All Performance", "Exhaust & Downpipes", "Intakes", "Turbos & Superchargers"]} start="All Performance" />,
};

export const Find: Example = {
  name: "find: a long list, narrowed as you type",
  render: () => <Pick find="Find a brand" names={["Akrapovič", "Alcon", "Brembo", "Bilstein", "BBS", "Eventuri", "HKS", "KW", "Mishimoto", "Öhlins", "Recaro"]} start="KW" />,
};
