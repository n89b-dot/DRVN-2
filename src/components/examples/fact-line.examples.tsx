import { FactLine } from "@/components/ui";

import type { Example, ExampleMeta } from "./types";

export default { title: "Facts and states/FactLine", component: FactLine } satisfies ExampleMeta;

export const Default: Example = {
  name: "A car's facts, and a member's",
  render: () => (
    <div className="grid max-w-[480px] gap-4">
      <FactLine
        facts={[
          { n: 6, label: "mods on it" },
          { n: 3, label: "parts off it for sale" },
          { n: 11, label: "photos" },
        ]}
      />
      <FactLine
        facts={[
          { n: "4.9", label: "rating" },
          { n: 2, label: "sold" },
          { n: 12, label: "followers" },
          { n: 2, label: "following" },
          { n: 3, label: "cars" },
        ]}
      />
    </div>
  ),
};

export const Zeros: Example = {
  name: "A zero fact is left out; with none left, nothing is drawn",
  render: () => (
    <div className="grid max-w-[480px] gap-4">
      <FactLine
        facts={[
          { n: 3, label: "mods on it" },
          { n: 0, label: "parts off it for sale" },
          { n: 2, label: "photos" },
        ]}
      />
      <FactLine facts={[{ n: 0, label: "sold" }, { n: null, label: "followers" }]} />
    </div>
  ),
};
