import { Checkbox } from "@/components/ui";

import type { Example, ExampleMeta } from "./types";

export default { title: "Forms/Checkbox", component: Checkbox } satisfies ExampleMeta;

export const Default: Example = {
  name: "Off and on",
  render: () => (
    <div className="grid gap-1">
      <Checkbox name="ex-checkbox-offers" label="Offers welcome" />
      <Checkbox name="ex-checkbox-clamps" label="Clamps and gaskets included" defaultChecked />
    </div>
  ),
};

export const WithHint: Example = {
  name: "With a hint",
  render: () => (
    <div className="max-w-[360px]">
      <Checkbox
        name="ex-checkbox-pickup"
        label="Local pickup in Portland, OR"
        hint="Buyers near you can collect the part instead of paying for shipping."
        defaultChecked
      />
    </div>
  ),
};

export const Disabled: Example = {
  name: "Disabled",
  render: () => (
    <div className="grid gap-1">
      <Checkbox name="ex-checkbox-fit" label="Potential matches for my garage" disabled />
      <Checkbox name="ex-checkbox-paid" label="Paid out to the account ending 4821" defaultChecked disabled />
    </div>
  ),
};

export const WithError: Example = {
  name: "Must be ticked: with its error",
  render: () => (
    <div className="max-w-[360px]">
      <Checkbox
        id="ex-checkbox-attest"
        name="ex-checkbox-attest"
        label="I confirm this condition disclosure is accurate."
        error="Confirm the disclosure to publish."
      />
    </div>
  ),
};

export const Pill: Example = {
  name: "Pill: a filter among pills, off and on",
  render: () => (
    <div className="grid max-w-[320px] gap-2">
      <Checkbox look="pill" name="ex-checkbox-fit" label="Potential matches for my garage" />
      <Checkbox look="pill" name="ex-checkbox-fit-on" label="Potential matches for 2022 BMW M4 Competition xDrive Coupe" defaultChecked />
    </div>
  ),
};
