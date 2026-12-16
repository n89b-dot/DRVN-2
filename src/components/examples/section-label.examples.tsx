import { SectionLabel } from "@/components/ui";

import { LONG_CAR_NAME } from "./fixtures";
import type { Example, ExampleMeta } from "./types";

export default { title: "Page frame/SectionLabel", component: SectionLabel } satisfies ExampleMeta;

export const Default: Example = {
  name: "An ink label over a section",
  render: () => (
    <div>
      <SectionLabel>Your garage</SectionLabel>
      <p>2019 Volkswagen Golf R, 1991 Toyota MR2 Turbo.</p>
    </div>
  ),
};

export const LongName: Example = {
  name: "A long car name",
  render: () => (
    <div className="max-w-[320px]">
      <SectionLabel>{`Parts that fit the ${LONG_CAR_NAME}`}</SectionLabel>
    </div>
  ),
};
