import { LiveDim } from "@/components/livesheet";
import { MetricCard } from "@/components/ui";

import type { Example, ExampleMeta } from "./types";

export default { title: "Facts and states/MetricCard", component: MetricCard } satisfies ExampleMeta;

export const Default: Example = {
  name: "A seller's figures: plain, live and nothing counted",
  render: () => (
    <div className="grid gap-3 sm:grid-cols-3">
      <MetricCard label="Active listings" value="7" stagger={0}>
        <LiveDim label="On the marketplace" value="7 live · 12 total" />
      </MetricCard>
      <MetricCard label="Offers" live valueLive value="3" stagger={1}>
        <LiveDim label="Oldest lapses in" value="2:14:09" live />
      </MetricCard>
      <MetricCard label="Watchers" blank value="0" stagger={2}>
        <LiveDim label="Nothing measured yet" value="0" blank />
      </MetricCard>
    </div>
  ),
};

export const Money: Example = {
  name: "Money, with nothing paid out yet",
  render: () => (
    <div className="grid gap-3 sm:grid-cols-2">
      <MetricCard label="Sold this month" value="$4,495.00">
        <LiveDim label="From 3 orders" value="$1,895.00 largest" />
      </MetricCard>
      <MetricCard label="Paid out" blank value="$0">
        <LiveDim label="Paid 2 days after delivery" value="$0" blank />
      </MetricCard>
    </div>
  ),
};

export const Linked: Example = {
  name: "A door to what it counts, with a rounded figure",
  render: () => (
    <div className="grid gap-3 sm:grid-cols-2">
      <MetricCard href="/admin/cases" label="Open cases" value={4} valueLive />
      <MetricCard label="GMV · 7d" value="$12.4k" valueTitle="$12,412.50" />
    </div>
  ),
};
