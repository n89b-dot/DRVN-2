"use client";

import { useState } from "react";

import { SwitchRow } from "@/components/ui";

import type { Example, ExampleMeta } from "./types";

export default { title: "Forms/SwitchRow", component: SwitchRow } satisfies ExampleMeta;

function Live({ label, hint, start }: { label: string; hint: string; start: boolean }) {
  const [on, setOn] = useState(start);
  return <SwitchRow label={label} hint={hint} checked={on} onChange={(event) => setOn(event.target.checked)} />;
}

export const Default: Example = {
  name: "On and off: a tap anywhere on the row flips it",
  render: () => (
    <div className="max-w-[480px]">
      <Live label="Offers and sales" hint="New offers, counters, accepted offers and sold parts" start />
      <Live label="Saves and likes on your parts" hint="Someone saves or likes one of your parts" start={false} />
    </div>
  ),
};

export const Failed: Example = {
  name: "A save that failed: the switch is back and the row says so",
  render: () => (
    <div className="max-w-[480px]">
      <SwitchRow
        label="Questions"
        hint="A buyer asks about one of your parts"
        checked
        readOnly
        error="That didn't save, so the switch is back as it was. Try again."
      />
    </div>
  ),
};

export const Inline: Example = {
  name: "Inline: the switch and a short name beside other controls",
  render: () => <InlineLive />,
};

function InlineLive() {
  const [on, setOn] = useState(true);
  return <SwitchRow inline label="Tell me" checked={on} onChange={(event) => setOn(event.target.checked)} />;
}
