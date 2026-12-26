import { TextField } from "@/components/ui";

import type { Example, ExampleMeta } from "./types";

export default { title: "Forms/TextField", component: TextField } satisfies ExampleMeta;

export const Default: Example = {
  name: "Empty",
  render: () => <TextField id="ex-textfield-empty" name="title" label="Title" placeholder="Volk Racing TE37 18x9.5 +38" />,
};

export const Filled: Example = {
  name: "Filled, with prefixes and a hint",
  render: () => (
    <div className="grid gap-4">
      <TextField
        id="ex-textfield-price"
        name="price"
        label="Price"
        prefix="$"
        inputMode="decimal"
        defaultValue="1,895.00"
        hint="Similar exhausts sold for $1,650.00 to $2,100.00."
      />
      <TextField id="ex-textfield-pn" name="part_number" label="Part number" prefix="PN" optional defaultValue="S-VW/T/10H" />
    </div>
  ),
};

export const Checks: Example = {
  name: "With an error, a live check and looks good",
  render: () => (
    <div className="grid gap-4">
      <TextField id="ex-textfield-error" name="title" label="Title" defaultValue="" error="A part needs a name before it can list." />
      <TextField id="ex-textfield-status" name="username" label="Username" defaultValue="kaito" status="Checking…" />
      <TextField id="ex-textfield-ok" name="username_ok" label="Username" defaultValue="kaito.nakamura" ok="Available" />
    </div>
  ),
};

export const Disabled: Example = {
  name: "Disabled",
  render: () => (
    <TextField
      id="ex-textfield-disabled"
      name="email"
      label="Email"
      type="email"
      disabled
      defaultValue="kaito@example.com"
      hint="Change it from the link in your settings email."
    />
  ),
};

export const Money: Example = {
  name: "Money: the asking price",
  render: () => <TextField id="ex-textfield-money" name="price" label="Asking price" money defaultValue="1450" />,
};

export const MoneyAsWritten: Example = {
  name: "Money: typed as it is written, with its range under it",
  render: () => (
    <TextField
      id="ex-textfield-money-written"
      name="amount"
      label="Your offer"
      money
      defaultValue="1,100"
      hint="Offers accepted from $900, up to the asking price of $1,250."
    />
  ),
};
