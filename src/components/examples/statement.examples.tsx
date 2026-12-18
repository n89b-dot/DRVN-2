import { SectionLabel, Statement } from "@/components/ui";

import type { Example, ExampleMeta } from "./types";

/**
 * Drawn as paragraphs here so this page keeps one h1; on a page a Statement
 * is its h1.
 */
export default { title: "Page frame/Statement", component: Statement } satisfies ExampleMeta;

export const Default: Example = {
  name: "Two tones: the words that carry it in black",
  render: () => (
    <Statement as="p">
      Parts for your <strong>2022 BMW M4 Competition</strong>
    </Statement>
  ),
};

export const LongCarName: Example = {
  name: "A long car name wraps as ordinary text",
  render: () => (
    <Statement as="p">
      Nothing listed for your <strong>2019 Alfa Romeo Giulia Quadrifoglio Verde Carbon Edition</strong> yet
    </Statement>
  ),
};

export const OneWord: Example = {
  name: "One short word: with nothing picked out, it is all black",
  render: () => <Statement as="p">Sold.</Statement>,
};

export const Sizes: Example = {
  name: "Every size: xs (24, then 32 from 1181px, inside a block), s, m, l and xl (one step up from 768px wide), page (40, growing to 64), and lead (32, then 64 from 1200px)",
  render: () => (
    <div className="grid gap-6">
      {(["xs", "s", "m", "l", "xl", "page", "lead"] as const).map((size) => (
        <Statement key={size} as="p" size={size}>
          <strong>Sell the parts</strong> you took off.
        </Statement>
      ))}
    </div>
  ),
};

export const Nothing: Example = {
  name: "Nothing to say: it draws nothing",
  render: () => (
    <div className="grid gap-2">
      <SectionLabel as="p">An empty Statement draws nothing below this line.</SectionLabel>
      <Statement as="p">{null}</Statement>
    </div>
  ),
};
