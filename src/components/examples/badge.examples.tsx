import { Badge } from "@/components/ui";

import { LISTINGS, LONG_CAR_NAME } from "./fixtures";
import type { Example, ExampleMeta } from "./types";

export default { title: "Facts and states/Badge", component: Badge } satisfies ExampleMeta;

export const Default: Example = {
  name: "Every state tone",
  render: () => (
    <div className="flex flex-wrap items-center gap-2">
      <Badge>Used</Badge>
      <Badge>Grade B</Badge>
      <Badge tone="ok">Delivered</Badge>
      <Badge tone="live">Live</Badge>
      <Badge tone="warn">Held</Badge>
      <Badge tone="info">Imported</Badge>
      <Badge tone="danger">Cancelled</Badge>
      <Badge tone="spent">Sold</Badge>
      <Badge tone="muted">Test mode</Badge>
      <Badge tone="emphasis">Console admin</Badge>
    </div>
  ),
};

export const Kind: Example = {
  name: "Kind: a neutral outline with an icon",
  render: () => (
    <div className="flex flex-wrap items-center gap-2">
      <Badge variant="kind" icon="garage">
        Build
      </Badge>
      <Badge variant="kind" icon="market">
        For sale
      </Badge>
    </div>
  ),
};

export const LongText: Example = {
  name: "A long car name on a phone",
  render: () => (
    <div className="max-w-[320px]">
      <Badge>Fits {LONG_CAR_NAME}</Badge>
    </div>
  ),
};

export const AsLink: Example = {
  name: "A link to what it marks, and a notice on a line of its own",
  render: () => (
    <div className="grid justify-items-start gap-2">
      <Badge href={`/listings/${LISTINGS.exhaust.id}`} tone="ok">
        For sale
      </Badge>
      <Badge as="p" tone="ok" role="status">
        Saved
      </Badge>
    </div>
  ),
};
