import { PageFrame, PageHead } from "@/components/ui";

import { LONG_NOTE } from "./fixtures";
import type { Example, ExampleMeta } from "./types";

export default {
  title: "Page frame/PageFrame",
  component: PageFrame,
  parameters: { layout: "fullscreen" },
} satisfies ExampleMeta;

export const Default: Example = {
  name: "The standard page column",
  render: () => (
    <PageFrame>
      <PageHead eyebrow="Garage" title="The cars you're building." />
      <p>{LONG_NOTE}</p>
    </PageFrame>
  ),
};

export const Wide: Example = {
  name: "Wide: a long list",
  render: () => (
    <PageFrame width="wide" className="pb-6">
      <PageHead eyebrow="Notifications" title="What happened while you were away" sub="Offers, sales and parts from sellers you follow." />
      <p>{LONG_NOTE}</p>
    </PageFrame>
  ),
};

export const Narrow: Example = {
  name: "Narrow (720px): a reading page",
  render: () => (
    <PageFrame width="narrow" className="pb-10">
      <PageHead eyebrow="Listing" title="Akrapovič Slip-On Line titanium exhaust" sub="From a 2019 Volkswagen Golf R." />
      <p>{LONG_NOTE}</p>
    </PageFrame>
  ),
};
