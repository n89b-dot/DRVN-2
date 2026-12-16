"use client";

import { useState } from "react";

import { Button, Readout, SectionLabel } from "@/components/ui";

import type { Example, ExampleMeta } from "./types";

/** A Readout is never a number of parts. */
export default { title: "Facts and states/Readout", component: Readout } satisfies ExampleMeta;

function Price() {
  const [price, setPrice] = useState(1250);
  return (
    <div className="grid justify-items-start gap-4">
      <Readout value={price} prefix="$" announce />
      <Button variant="ghost" onClick={() => setPrice(price === 1250 ? 1480 : 1250)}>
        {price === 1250 ? "Counter at $1,480" : "Back to $1,250"}
      </Button>
    </div>
  );
}

export const Default: Example = {
  name: "A price: press to change it and the digits roll, units first",
  render: () => <Price />,
};

export const LongFigure: Example = {
  name: "A long figure",
  render: () => <Readout value={1284500} prefix="$" />,
};

export const Short: Example = {
  name: "Two days, with a leading zero in the second tone",
  render: () => <Readout value={2} digits={2} />,
};

export const Nothing: Example = {
  name: "No figure: it draws nothing",
  render: () => (
    <div className="grid gap-2">
      <SectionLabel as="p">A Readout with no figure draws nothing below this line.</SectionLabel>
      <Readout value={null} />
    </div>
  ),
};
