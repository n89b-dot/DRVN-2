import { CarHead } from "@/components/commerce";
import { Button, TextLink } from "@/components/ui";

import { CARS } from "./fixtures";
import type { Example, ExampleMeta } from "./types";

export default { title: "Cards and rows/CarHead", component: CarHead } satisfies ExampleMeta;

const actions = (
  <>
    <Button variant="live">List a part off it</Button>
    <Button>Edit the car</Button>
    <TextLink href="/cars/golf-r">View the car&apos;s page →</TextLink>
  </>
);

export const Default: Example = {
  name: "Your car: photo, name, colour and tags, actions and facts",
  render: () => (
    <CarHead
      car={CARS.golfR}
      label="Your car"
      color="Lapiz Blue"
      tags={["mk7.5", "ea888", "dsg"]}
      actions={actions}
      facts={[
        { n: 6, label: "mods on it" },
        { n: 11, label: "photos" },
      ]}
    />
  ),
};

export const NoPhoto: Example = {
  name: "The long name with no photo, no colour and no facts",
  render: () => <CarHead car={CARS.giulia} label="Your car" actions={actions} facts={[{ n: 0, label: "mods on it" }]} />,
};
