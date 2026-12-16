import { PageFade, PageHead } from "@/components/ui";

import type { Example, ExampleMeta } from "./types";

/**
 * PageFade draws nothing of its own: each page group's template wraps the
 * page in it, so changing page is a short fade. Move between pages of
 * this site to see it; this example only shows what it wraps.
 */
export default { title: "Page frame/PageFade", component: PageFade } satisfies ExampleMeta;

export const Default: Example = {
  name: "Wrapping a page: when the address changes, this fades out over the next page",
  render: () => (
    <PageFade>
      <PageHead eyebrow="Marketplace" title="Used parts off modified cars" sub="Changing page fades this out over the next page, which can be tapped at once." />
    </PageFade>
  ),
};
