import { BeforeAfter } from "@/components/ui";

import { PHOTO } from "./fixtures";
import type { Example, ExampleMeta } from "./types";

export default { title: "Photos/BeforeAfter", component: BeforeAfter } satisfies ExampleMeta;

export const Default: Example = {
  name: "Drag or use the arrow keys to compare",
  render: () => (
    <div className="max-w-[560px]">
      <BeforeAfter beforeUrl={PHOTO.golfR} afterUrl={PHOTO.golfRSide} />
    </div>
  ),
};

export const Labelled: Example = {
  name: "Named labels, on a phone",
  render: () => (
    <div className="max-w-[360px]">
      <BeforeAfter
        beforeUrl={PHOTO.mr2}
        afterUrl={PHOTO.mr2Side}
        beforeLabel="Stock height"
        afterLabel="KW V3, 25 mm lower"
      />
    </div>
  ),
};
