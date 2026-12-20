"use client";

import { useState } from "react";

import { BottomSheet, Button, Checkbox, Select, TextField } from "@/components/ui";

import type { Example, ExampleMeta } from "./types";

export default { title: "Dialogs and sheets/BottomSheet", component: BottomSheet } satisfies ExampleMeta;

function Refinements({ prefix }: { prefix: string }) {
  return (
    <div className="grid gap-3">
      <Select id={`${prefix}-condition`} name="condition" label="Condition" defaultValue="" className="w-full max-w-none">
        <option value="">Any condition</option>
        <option value="new">New</option>
        <option value="used">Used</option>
      </Select>
      <TextField id={`${prefix}-location`} name="location" label="Seller location" placeholder="City or state" className="w-full max-w-none" />
      <Checkbox name={`${prefix}-fit`} label="Potential matches for my 2019 Volkswagen Golf R" />
    </div>
  );
}

function OpenSheet({
  prefix,
  button,
  align,
  inlineFrom,
  title,
}: {
  prefix: string;
  button: string;
  align?: "center";
  inlineFrom?: "sm";
  title?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="grid justify-items-start gap-3">
      <Button variant="ghost" onClick={() => setOpen(true)}>
        {button}
      </Button>
      <BottomSheet open={open} onClose={() => setOpen(false)} label="Refine parts" align={align} inlineFrom={inlineFrom} title={title}>
        <Refinements prefix={prefix} />
      </BottomSheet>
    </div>
  );
}

export const Default: Example = {
  name: "From the bottom at every width",
  render: () => <OpenSheet prefix="ex-bsheet-bottom" button="Refine parts" />,
};

export const Centred: Example = {
  name: "Centred from 640px",
  render: () => <OpenSheet prefix="ex-bsheet-centre" button="Refine parts" align="center" />,
};

export const Inline: Example = {
  name: "A sheet on phones, in the page from 640px",
  render: () => <OpenSheet prefix="ex-bsheet-inline" button="Refine parts (phones)" inlineFrom="sm" />,
};

export const Titled: Example = {
  name: "Titled: its name and a round × at the top, no Done under it",
  render: () => <OpenSheet prefix="ex-bsheet-titled" button="Refine parts (titled)" title="Refine" />,
};
