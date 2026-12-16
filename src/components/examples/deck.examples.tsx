import { Block, Deck, MetricCard, TileHead } from "@/components/ui";

import type { Example, ExampleMeta } from "./types";

export default { title: "Page frame/Deck", component: Deck } satisfies ExampleMeta;

export const Default: Example = {
  name: "Stacked blocks",
  render: () => (
    <Deck>
      <Block>
        <TileHead label="Shipping" />
        <p>Shipped by the seller from Austin, TX.</p>
      </Block>
      <Block>
        <TileHead label="Returns" />
        <p>Not as described? Open a case within 3 days of delivery.</p>
      </Block>
    </Deck>
  ),
};

export const Split: Example = {
  name: "Split: a wide column and a narrow one",
  render: () => (
    <Deck layout="split">
      <Block>
        <TileHead label="Recent orders" />
        <p>Three orders this week.</p>
      </Block>
      <Block>
        <TileHead label="Payouts" />
        <p>Paid 2 days after delivery.</p>
      </Block>
    </Deck>
  ),
};

export const Figures: Example = {
  name: "Figures: four across",
  render: () => (
    <Deck layout="figures">
      <MetricCard label="Active listings" value="7" />
      <MetricCard label="Offers" value="3" valueLive />
      <MetricCard label="Watchers" value="12" />
      <MetricCard label="Paid out" value="$0" blank />
    </Deck>
  ),
};
