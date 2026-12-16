import { Block, SectionLabel, TextLink, TileHead } from "@/components/ui";

import { LISTINGS, LONG_CAR_NAME } from "./fixtures";
import type { Example, ExampleMeta } from "./types";

export default { title: "Cards and rows/Block", component: Block } satisfies ExampleMeta;

export const Default: Example = {
  name: "A section of a page in its raised box",
  render: () => (
    <div className="max-w-[480px]">
      <Block>
        <TileHead label="Buyer protection" />
        <p className="text-body">If the part does not arrive or is not as described, you get your money back.</p>
      </Block>
    </div>
  ),
};

export const Quiet: Example = {
  name: "Quiet: sunk back for what is secondary",
  render: () => (
    <div className="max-w-[480px]">
      <Block quiet>
        <SectionLabel variant="heading">Where it came from</SectionLabel>
        <p className="mt-2 text-body">Off a {LONG_CAR_NAME}, sold with the car&apos;s own fitment.</p>
      </Block>
    </div>
  ),
};

export const Link: Example = {
  name: "The whole box is a link",
  render: () => (
    <div className="max-w-[480px]">
      <Block href={`/listings/${LISTINGS.exhaust.id}`}>
        <SectionLabel>To dispatch</SectionLabel>
        <p className="mt-2 text-body">{LISTINGS.exhaust.title}</p>
      </Block>
    </div>
  ),
};

export const Reveal: Example = {
  name: "Comes in with the page",
  render: () => (
    <div className="max-w-[480px]">
      <Block reveal>
        <p className="text-body">Arrives with the page&apos;s entrance movement.</p>
        <TextLink href="/orders">All orders →</TextLink>
      </Block>
    </div>
  ),
};

export const Choice: Example = {
  name: "One choice to press",
  render: () => (
    <Block as="button" className="w-full text-left">
      Akrapovič Slip-On Line titanium exhaust — $1,895.00
    </Block>
  ),
};
