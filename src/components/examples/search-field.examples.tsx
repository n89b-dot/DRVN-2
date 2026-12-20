import { SearchField } from "@/components/ui";

import { LONG_CAR_NAME } from "./fixtures";
import type { Example, ExampleMeta } from "./types";

export default { title: "Forms/SearchField", component: SearchField } satisfies ExampleMeta;

export const Default: Example = {
  name: "Empty",
  render: () => <SearchField label="Search parts" name="ex-search-empty" placeholder="Search parts" className="w-full" />,
};

export const Filled: Example = {
  name: "With a query",
  render: () => <SearchField label="Search parts" name="ex-search-filled" defaultValue="TE37" className="w-full" />,
};

export const LongQuery: Example = {
  name: "A long query on a phone",
  render: () => (
    <div className="max-w-[320px]">
      <SearchField
        label="Search parts"
        name="ex-search-long"
        defaultValue={`intake housing ${LONG_CAR_NAME}`}
        className="w-full"
      />
    </div>
  ),
};

export const Clear: Example = {
  name: "With its own clear, while there is text",
  render: () => (
    <SearchField label="Search parts" name="ex-search-clear" placeholder="Search parts" defaultValue="coilovers" clear="search" />
  ),
};
