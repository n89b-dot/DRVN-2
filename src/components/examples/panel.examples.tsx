import { ButtonLink, Panel, Readout, SectionLabel, Statement } from "@/components/ui";

import type { Example, ExampleMeta } from "./types";

/** At most one Panel to a page; this page shows several only to compare them. */
export default { title: "Cards and rows/Panel", component: Panel } satisfies ExampleMeta;

export const Default: Example = {
  name: "What a page ends on: a statement and what to press",
  render: () => (
    <Panel aria-labelledby="panel-example-sell">
      <SectionLabel as="p" id="panel-example-sell">
        Selling
      </SectionLabel>
      <Statement as="p">
        <strong>Sell the parts</strong> you took off.
      </Statement>
      <div className="flex flex-wrap gap-2">
        <ButtonLink href="/sell" variant="live">List a part</ButtonLink>
        <ButtonLink href="/sell/import" variant="ghost">
          Import a listing
        </ButtonLink>
      </div>
    </Panel>
  ),
};

export const LongCarName: Example = {
  name: "A long car name wraps inside it",
  render: () => (
    <Panel>
      <Statement as="p">
        <strong>Fits your</strong> 2019 Alfa Romeo Giulia Quadrifoglio Verde Carbon Edition
      </Statement>
    </Panel>
  ),
};

export const WithReadout: Example = {
  name: "With a readout: a figure that is always there",
  render: () => (
    <Panel>
      <div className="flex flex-wrap items-end gap-4">
        <Readout value={2} digits={2} />
        <Statement as="p" size="s">
          <strong>days after delivery,</strong> the seller is paid.
        </Statement>
      </div>
    </Panel>
  ),
};

export const OneWord: Example = {
  name: "One short word",
  render: () => (
    <Panel>
      <Statement as="p">Sold.</Statement>
    </Panel>
  ),
};

export const Nothing: Example = {
  name: "Nothing in it: it draws nothing",
  render: () => (
    <div className="grid gap-2">
      <SectionLabel as="p">An empty Panel draws nothing below this line.</SectionLabel>
      <Panel>{null}</Panel>
    </div>
  ),
};
