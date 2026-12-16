"use client";

import { useState } from "react";

import { FieldGroup, Radio } from "@/components/ui";

import type { Example, ExampleMeta } from "./types";

export default { title: "Forms/FieldGroup", component: FieldGroup } satisfies ExampleMeta;

function Unit() {
  const [unit, setUnit] = useState("each");
  return (
    <FieldGroup legend="Unit" hint="How the price is counted.">
      <span className="flex gap-5">
        <Radio name="ex-group-unit" value="each" label="Each" checked={unit === "each"} onChange={() => setUnit("each")} />
        <Radio name="ex-group-unit" value="pair" label="Pair" checked={unit === "pair"} onChange={() => setUnit("pair")} />
        <Radio name="ex-group-unit" value="set" label="Set" checked={unit === "set"} onChange={() => setUnit("set")} />
      </span>
    </FieldGroup>
  );
}

export const Default: Example = {
  name: "Choices under one name, with a hint",
  render: () => <Unit />,
};

export const WithError: Example = {
  name: "With an error",
  render: () => (
    <FieldGroup legend="Condition" error="Choose the part's condition.">
      <span className="flex gap-5">
        <Radio name="ex-group-cond" value="new" label="New" />
        <Radio name="ex-group-cond" value="used" label="Used" />
      </span>
    </FieldGroup>
  ),
};
