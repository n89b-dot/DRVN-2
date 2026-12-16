import { RatingStars } from "@/components/ui";

import type { Example, ExampleMeta } from "./types";

export default { title: "Facts and states/RatingStars", component: RatingStars } satisfies ExampleMeta;

export const Default: Example = {
  name: "Four out of five",
  render: () => <RatingStars rating={4} />,
};

export const Range: Example = {
  name: "From none to five (4.6 rounds to five)",
  render: () => (
    <div className="grid gap-2">
      <RatingStars rating={0} />
      <RatingStars rating={2} />
      <RatingStars rating={4.6} />
    </div>
  ),
};
