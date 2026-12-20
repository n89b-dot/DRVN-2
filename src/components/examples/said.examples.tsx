"use client";

import { useState } from "react";

import { Button, Said } from "@/components/ui";
import { StatusChip } from "@/components/commerce";

import type { Example, ExampleMeta } from "./types";

/**
 * Said changes words in place, once: press the button and the new words
 * fade up as the old fade out over them.
 */
export default { title: "Page frame/Said", component: Said } satisfies ExampleMeta;

const STATUSES = ["paid", "shipped", "delivered"] as const;

function Changing() {
  const [at, setAt] = useState(0);
  const status = STATUSES[at % STATUSES.length];
  const line = `${12 - (at % 3) * 4} parts found`;
  return (
    <div className="grid justify-items-start gap-3">
      <h2 className="text-section">
        <Said block words={line}>{line}</Said>
      </h2>
      <StatusChip status={status} />
      <Button size="s" onClick={() => setAt(at + 1)}>
        Change the words
      </Button>
    </div>
  );
}

export const Default: Example = {
  name: "A line and a status word: press to change them, and each is said once",
  render: () => <Changing />,
};
