"use client";

import { useState } from "react";

import { Button, Readout, SectionLabel } from "@/components/ui";

import type { Example, ExampleMeta } from "./types";

/** A Readout is never a number of parts. */
export default { title: "Facts and states/Readout", component: Readout } satisfies ExampleMeta;

function Price() {
  const [cents, setCents] = useState(13000);
  return (
    <div className="grid justify-items-start gap-4">
      <Readout cents={cents} announce />
      <Button variant="ghost" onClick={() => setCents(cents === 13000 ? 12999 : 13000)}>
        {cents === 13000 ? "Counter at $129.99" : "Back to $130"}
      </Button>
    </div>
  );
}

export const Default: Example = {
  name: "A price, in cents: press to change it and the digits roll, cents first",
  render: () => <Price />,
};

export const Cents: Example = {
  name: "Cents are shown when they are not zero, never rounded",
  render: () => <Readout cents={12999} />,
};

export const LongFigure: Example = {
  name: "A long figure",
  render: () => <Readout cents={128450099} />,
};

export const Short: Example = {
  name: "Two days: a whole figure, with a leading zero in the second tone",
  render: () => <Readout value={2} digits={2} />,
};

export const Sizes: Example = {
  name: "Statement's sizes: s, m, l and xl (one step up from 768px wide)",
  render: () => (
    <div className="grid justify-items-start gap-4">
      {(["s", "m", "l", "xl"] as const).map((size) => (
        <Readout key={size} cents={12999} size={size} />
      ))}
    </div>
  ),
};

export const Nothing: Example = {
  name: "A figure it cannot draw exactly: it draws nothing",
  render: () => (
    <div className="grid gap-2">
      <SectionLabel as="p">A readout with no figure, or half a cent, draws nothing below this line.</SectionLabel>
      <Readout cents={null} />
      <Readout cents={12999.5} />
    </div>
  ),
};
