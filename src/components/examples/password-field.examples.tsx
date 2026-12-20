import { PasswordField } from "@/components/ui";

import type { Example, ExampleMeta } from "./types";

export default { title: "Forms/PasswordField", component: PasswordField } satisfies ExampleMeta;

export const Default: Example = {
  name: "Empty",
  render: () => <PasswordField id="ex-password-empty" label="Password" autoComplete="off" />,
};

export const Filled: Example = {
  name: "Filled, with a hint (press the eye to show it)",
  render: () => (
    <PasswordField
      id="ex-password-filled"
      label="New password"
      autoComplete="off"
      defaultValue="example-only-not-real"
      hint="At least 10 characters."
    />
  ),
};

export const ErrorAndOk: Example = {
  name: "With an error, and looks good",
  render: () => (
    <div className="grid gap-4">
      <PasswordField
        id="ex-password-error"
        label="Password"
        autoComplete="off"
        defaultValue="short"
        error="Use at least 10 characters."
      />
      <PasswordField
        id="ex-password-ok"
        label="Confirm password"
        autoComplete="off"
        defaultValue="example-only-not-real"
        ok="The passwords match"
      />
    </div>
  ),
};

export const Disabled: Example = {
  name: "Disabled",
  render: () => (
    <PasswordField
      id="ex-password-disabled"
      label="Password"
      autoComplete="off"
      disabled
      hint="Signed in with a link from your email, so there is no password to change."
    />
  ),
};
