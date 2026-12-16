import { NarrowColumn, PageHead } from "@/components/ui";

import { LONG_NOTE } from "./fixtures";
import type { Example, ExampleMeta } from "./types";

export default {
  title: "Page frame/NarrowColumn",
  component: NarrowColumn,
  parameters: { layout: "fullscreen" },
} satisfies ExampleMeta;

export const Default: Example = {
  name: "Narrow (720px): a reading page",
  render: () => (
    <NarrowColumn>
      <PageHead eyebrow="Listing" title="Akrapovič Slip-On Line titanium exhaust" sub="From a 2019 Volkswagen Golf R." />
      <p>{LONG_NOTE}</p>
    </NarrowColumn>
  ),
};

export const Medium: Example = {
  name: "Medium",
  render: () => (
    <NarrowColumn width="medium">
      <PageHead eyebrow="Saved" title="Parts you saved" sub="Four parts, two sellers you follow." />
      <p>{LONG_NOTE}</p>
    </NarrowColumn>
  ),
};

export const Wide: Example = {
  name: "Wide: a long list",
  render: () => (
    <NarrowColumn width="wide">
      <PageHead eyebrow="Notifications" title="What happened while you were away" sub="Offers, sales and parts from sellers you follow." />
      <p>{LONG_NOTE}</p>
    </NarrowColumn>
  ),
};
