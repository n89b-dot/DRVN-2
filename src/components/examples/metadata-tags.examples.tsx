import { MetadataTags } from "@/components/ui";

import { LONG_CAR_NAME } from "./fixtures";
import type { Example, ExampleMeta } from "./types";

export default { title: "Facts and states/MetadataTags", component: MetadataTags } satisfies ExampleMeta;

export const Default: Example = {
  name: "A part's tags",
  render: () => <MetadataTags tags={["Titanium", "Slip-on", "Valved", "Akrapovič"]} />,
};

export const Wrapping: Example = {
  name: "Long tags wrapping on a phone",
  render: () => (
    <div className="max-w-[320px]">
      <MetadataTags
        tags={[LONG_CAR_NAME, "Carbon fibre", "Both sides", "Heat shield included", "Part number 50547345"]}
      />
    </div>
  ),
};
