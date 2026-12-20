import { CarHead } from "@/components/commerce";
import { Button, ButtonLink, TextLink } from "@/components/ui";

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

export const BuiltBy: Example = {
  name: "Someone else's car: who built it, Save and Like",
  render: () => (
    <CarHead
      car={CARS.golfR}
      by={{ name: "Kaito Nakamura", href: "/u/kaito" }}
      color="Lapiz Blue"
      tags={["mk7.5", "track"]}
      actions={
        <>
          <Button>Save</Button>
          <ButtonLink href="/cars/golf-r">Like</ButtonLink>
        </>
      }
      facts={[
        { n: 6, label: "mods on it" },
        { n: 3, label: "parts off it for sale" },
        { n: 11, label: "photos" },
      ]}
    />
  ),
};

export const Compact: Example = {
  name: "Compact, on Manage: a small photo beside the name, all in ink",
  render: () => (
    <CarHead
      compact
      titleAs="h2"
      car={CARS.golfR}
      actions={<TextLink href="/cars/golf-r">View its page →</TextLink>}
    />
  ),
};

export const CompactNoPhoto: Example = {
  name: "Compact with the long name and no photo: the plain plate, the name wrapping",
  render: () => <CarHead compact titleAs="h2" car={CARS.giulia} />,
};
