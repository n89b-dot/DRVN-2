import { FieldError, PlainInput } from "@/components/ui";

import type { Example, ExampleMeta } from "./types";

export default { title: "Forms/FieldError", component: FieldError } satisfies ExampleMeta;

export const Default: Example = {
  name: "Tied to its control",
  render: () => (
    <div className="grid max-w-[360px] gap-1">
      <PlainInput aria-label="Code" aria-invalid aria-describedby="ex-err-code" defaultValue="12345" />
      <FieldError id="ex-err-code">That code has expired. Ask for a new one.</FieldError>
    </div>
  ),
};

export const Empty: Example = {
  name: "Empty: draws nothing",
  render: () => <FieldError />,
};
