import { Button, PageHead, Statement } from "@/components/ui";

import { LONG_CAR_NAME } from "./fixtures";
import type { Example, ExampleMeta } from "./types";

export default { title: "Page frame/PageHead", component: PageHead } satisfies ExampleMeta;

export const Default: Example = {
  name: "Eyebrow, title and sub line",
  render: () => (
    <PageHead eyebrow="Selling" title="Your shop" sub="Two offers are waiting on you, and one order needs shipping." />
  ),
};

export const TitleOnly: Example = {
  name: "Title only",
  render: () => <PageHead title="Messages" />,
};

export const LongCarName: Example = {
  name: "A long car name, with an action row under it",
  render: () => (
    <PageHead eyebrow="Garage" title={LONG_CAR_NAME} sub="Parts that came off this car, and parts that fit it.">
      <div className="mt-4 flex flex-wrap gap-3">
        <Button variant="live">List a part from this car</Button>
        <Button variant="ghost">Edit the car</Button>
      </div>
    </PageHead>
  ),
};

export const Revealed: Example = {
  name: "Revealed on entry",
  render: () => <PageHead reveal eyebrow="Marketplace" title="Used parts off modified cars" />,
};

export const Marked: Example = {
  name: "A marked last word",
  render: () => <PageHead reveal eyebrow="Sell" title="List a" mark="part." sub="Link it to a car in your garage and buyers see the build it came off." />,
};

export const Task: Example = {
  name: "A task head, its sub line kept on a phone",
  render: () => (
    <PageHead task eyebrow="Orders" title="Track what's" mark="in flight." sub="Purchases and sales, with dispatch and delivery dates as they land." keepSub />
  ),
};

export const Figure: Example = {
  name: "A figure beside the head: a queue's oldest wait",
  render: () => (
    <PageHead eyebrow="Disputes" figure={{ value: 6, unit: "days", label: "the oldest has waited" }}>
      <Statement size="s">
        <strong>3 open,</strong> one past the 4-day SLA.
      </Statement>
    </PageHead>
  ),
};
