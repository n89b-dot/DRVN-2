import { FormStatus } from "@/components/ui";

import type { Example, ExampleMeta } from "./types";

export default { title: "Forms/FormStatus", component: FormStatus } satisfies ExampleMeta;

export const Default: Example = {
  name: "An error, then a note",
  render: () => (
    <div className="grid max-w-[360px] gap-2">
      <FormStatus>Your card was declined. Try another card.</FormStatus>
      <FormStatus tone="note">If that email has an account, a reset link is on its way.</FormStatus>
    </div>
  ),
};

export const Empty: Example = {
  name: "Empty: on the page but hidden, ready to speak",
  render: () => <FormStatus />,
};
