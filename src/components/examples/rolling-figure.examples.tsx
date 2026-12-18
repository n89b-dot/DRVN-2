"use client";

import { useState } from "react";

import { Button, RollingFigure, Statement } from "@/components/ui";

import type { Example, ExampleMeta } from "./types";

/** A count as a word in a sentence: it rolls when it changes. */
export default { title: "Facts and states/RollingFigure", component: RollingFigure } satisfies ExampleMeta;

function Count() {
  const [now, setNow] = useState<{ value: number; from: number | null }>({ value: 4, from: null });
  return (
    <div className="grid justify-items-start gap-4">
      <Statement as="p" size="lead">
        <strong key={`${now.from}-${now.value}`}>
          <RollingFigure value={now.value} from={now.from} />
        </strong>{" "}
        parts for your <strong>2019 Toyota Supra</strong>
      </Statement>
      <Button variant="ghost" onClick={() => setNow({ value: now.value === 4 ? 12 : 4, from: now.value })}>
        {now.value === 4 ? "Roll to 12" : "Roll back to 4"}
      </Button>
    </div>
  );
}

export const Default: Example = {
  name: "A count in a sentence: press to change it and the digits roll, units first",
  render: () => <Count />,
};

export const Still: Example = {
  name: "Drawn still: no figure it was",
  render: () => (
    <Statement as="p" size="lead">
      <strong>
        <RollingFigure value={9} />
      </strong>{" "}
      Engine parts for your <strong>2003 BMW M3</strong>
    </Statement>
  ),
};

export const Capped: Example = {
  name: "Past the cap: the digits roll and the + stands still",
  render: () => (
    <Statement as="p" size="lead">
      <strong>
        <RollingFigure value={99} text="99+" from={0} />
      </strong>{" "}
      parts for your <strong>2022 BMW M4 Competition</strong>
    </Statement>
  ),
};
