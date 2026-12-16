import { Badge, Button, DataRow } from "@/components/ui";

import { LONG_CAR_NAME, LONG_NOTE } from "./fixtures";
import type { Example, ExampleMeta } from "./types";

export default { title: "Facts and states/DataRow", component: DataRow } satisfies ExampleMeta;

export const Default: Example = {
  name: "Read-only values",
  render: () => (
    <div className="max-w-[560px]">
      <DataRow label="Username" value="@kaito" />
      <DataRow label="Display name" value="Kaito Nakamura" />
      <DataRow label="Location" value="Portland, OR" note="Shown on your public profile" />
    </div>
  ),
};

export const WithEnd: Example = {
  name: "With a trailing state or action",
  render: () => (
    <div className="max-w-[560px]">
      <DataRow label="Exhaust" value="Akrapovič Slip-On Line, titanium" end={<Badge tone="live">For sale $1,895.00</Badge>} />
      <DataRow
        label="Wheels"
        value="Volk Racing TE37 18x9.5 +38"
        end={
          <Button variant="quiet" onClick={() => {}}>
            Sell it
          </Button>
        }
      />
    </div>
  ),
};

export const LongValues: Example = {
  name: "A long value and a long note on a phone",
  render: () => (
    <div className="max-w-[320px]">
      <DataRow label="Came off" value={LONG_CAR_NAME} note={LONG_NOTE} />
    </div>
  ),
};
