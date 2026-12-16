"use client";

import { useState } from "react";

import { TabNav } from "@/components/ui";

import type { Example, ExampleMeta } from "./types";

export default { title: "Moving around/TabNav", component: TabNav } satisfies ExampleMeta;

function Picker({ tabs, start }: { tabs: string[]; start: string }) {
  const [active, setActive] = useState(start);
  return <TabNav tabs={tabs} active={active} onChange={setActive} />;
}

export const Default: Example = {
  name: "Three sections: press one to pick it",
  render: () => <Picker tabs={["Details", "Shipping", "Seller"]} start="Details" />,
};

export const Many: Example = {
  name: "Many sections on a phone",
  render: () => (
    <div className="max-w-[358px]">
      <Picker tabs={["Account", "Notifications", "Payments", "Shipping", "Privacy"]} start="Payments" />
    </div>
  ),
};
