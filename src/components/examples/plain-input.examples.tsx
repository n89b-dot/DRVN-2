import { PlainInput } from "@/components/ui";

import type { Example, ExampleMeta } from "./types";

export default { title: "Forms/PlainInput", component: PlainInput } satisfies ExampleMeta;

export const Default: Example = {
  name: "Inside its own label",
  render: () => (
    <label className="inline-flex items-center gap-2">
      <PlainInput type="checkbox" name="is_collection" defaultChecked />
      Collect in person instead
    </label>
  ),
};

export const Named: Example = {
  name: "Named with aria-label, in a row",
  render: () => (
    <div className="flex gap-2">
      <PlainInput aria-label="Make" name="make" defaultValue="Volkswagen" className="min-w-0 flex-1" />
      <PlainInput aria-label="Model" name="model" defaultValue="Golf R" className="min-w-0 flex-1" />
    </div>
  ),
};

export const Unstyled: Example = {
  name: "Unstyled: the plain browser control",
  render: () => (
    <label className="inline-flex items-center gap-2">
      <PlainInput type="checkbox" unstyled name="ex-unstyled" />
      Email me when it drops
    </label>
  ),
};
