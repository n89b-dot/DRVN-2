"use client";

import { useState, type ReactNode } from "react";

import { ComboField, type ComboOption } from "@/components/ui";

import type { Example, ExampleMeta } from "./types";

export default { title: "Forms/ComboField", component: ComboField } satisfies ExampleMeta;

const MAKES: ComboOption[] = [
  { id: "volkswagen", label: "Volkswagen", keywords: ["VW"], note: "Germany" },
  { id: "toyota", label: "Toyota", keywords: ["Toyoda"], note: "Japan" },
  { id: "honda", label: "Honda", note: "Japan" },
  { id: "subaru", label: "Subaru", note: "Japan" },
  { id: "nissan", label: "Nissan", keywords: ["Datsun"], note: "Japan" },
  { id: "mazda", label: "Mazda", note: "Japan" },
  { id: "bmw", label: "BMW", note: "Germany" },
  { id: "porsche", label: "Porsche", note: "Germany" },
  { id: "alfa-romeo", label: "Alfa Romeo", keywords: ["Alfa"], note: "Italy" },
  { id: "mitsubishi", label: "Mitsubishi", note: "Japan" },
];

const ALFA_MODELS: ComboOption[] = [
  { id: "giulia-quadrifoglio", label: "Giulia Quadrifoglio", note: "2017–2024" },
  { id: "giulia", label: "Giulia", note: "2017–2024" },
  { id: "stelvio", label: "Stelvio", note: "2018–2024" },
  { id: "4c", label: "4C", note: "2015–2020" },
];

function PickMake({
  id,
  initial = null,
  options = MAKES,
  label = "Make",
  ...rest
}: {
  id: string;
  initial?: string | null;
  options?: ComboOption[];
  label?: string;
  hint?: string;
  error?: string;
  disabled?: boolean;
  placeholder?: string;
  footer?: ReactNode;
}) {
  const [value, setValue] = useState<string | number | null>(initial);
  return (
    <ComboField
      id={id}
      label={label}
      options={options}
      value={value}
      onChange={(option) => setValue(option?.id ?? null)}
      {...rest}
    />
  );
}

export const Default: Example = {
  name: "Empty",
  render: () => <PickMake id="ex-combo-empty" placeholder="Search makes" />,
};

export const Filled: Example = {
  name: "Filled, with a long model name",
  render: () => (
    <PickMake id="ex-combo-filled" label="Model" options={ALFA_MODELS} initial="giulia-quadrifoglio" />
  ),
};

export const WithHint: Example = {
  name: "With a hint and a way out",
  render: () => (
    <PickMake
      id="ex-combo-hint"
      placeholder="Search makes"
      hint="Nicknames match too: try VW or Toyoda."
      footer={<span>Can&rsquo;t find it? Type the make on the next step.</span>}
    />
  ),
};

export const ErrorAndDisabled: Example = {
  name: "With an error, and disabled",
  render: () => (
    <div className="grid gap-4">
      <PickMake id="ex-combo-error" placeholder="Search makes" error="Choose the make before the model." />
      <PickMake id="ex-combo-disabled" label="Model" options={ALFA_MODELS} placeholder="Choose a make first" disabled />
    </div>
  ),
};
