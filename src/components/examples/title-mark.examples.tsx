import { SectionLabel, TitleMark } from "@/components/ui";

import type { Example, ExampleMeta } from "./types";

export default { title: "Page frame/TitleMark", component: TitleMark } satisfies ExampleMeta;

export const Default: Example = {
  name: "A card's heading",
  render: () => (
    <div className="max-w-[480px]">
      <SectionLabel>Access · recovery</SectionLabel>
      <h1 className="mt-1">
        Lost your <TitleMark>key.</TitleMark>
      </h1>
    </div>
  ),
};
