import { Button, DangerPanel } from "@/components/ui";

import { LONG_CAR_NAME } from "./fixtures";
import type { Example, ExampleMeta } from "./types";

export default { title: "Notes and loading/DangerPanel", component: DangerPanel } satisfies ExampleMeta;

export const Default: Example = {
  name: "Deleting a car",
  render: () => (
    <DangerPanel label="Delete this car" action={<Button>Delete this car</Button>}>
      Removes the {LONG_CAR_NAME}, its page, its photos and what&apos;s on it. Parts you&apos;ve already sold keep their record. This can&apos;t be undone.
    </DangerPanel>
  ),
};

export const WithOffers: Example = {
  name: "Taking a listing down that has offers",
  render: () => (
    <DangerPanel label="Take it down" action={<Button>Withdraw it</Button>}>
      It has offers, so it can&apos;t be deleted. Withdrawing takes it off the market, ends its offers and tells each buyer; the history stays.
    </DangerPanel>
  ),
};
