import { ButtonLink, TextLink } from "@/components/ui";

import { LONG_CAR_NAME } from "./fixtures";
import type { Example, ExampleMeta } from "./types";

export default { title: "Actions/TextLink", component: TextLink } satisfies ExampleMeta;

export const Default: Example = {
  name: "A link of its own",
  render: () => <TextLink href="/marketplace">View all</TextLink>,
};

export const Quiet: Example = {
  name: "A minor action beside a row",
  render: () => (
    <div className="flex items-center justify-between gap-4">
      <span>Akrapovič Slip-On exhaust</span>
      <TextLink tone="quiet" onClick={() => undefined}>
        Replace
      </TextLink>
    </div>
  ),
};

export const Fine: Example = {
  name: "Small and grey, under everything else",
  render: () => (
    <TextLink tone="fine" onClick={() => undefined}>
      Report this listing
    </TextLink>
  ),
};

export const Inline: Example = {
  name: "A link inside a sentence",
  render: () => (
    <p>
      Paying by card? Read how{" "}
      <TextLink tone="inline" href="/protection">
        buyer protection
      </TextLink>{" "}
      works before you buy.
    </p>
  ),
};

export const External: Example = {
  name: "Another site, opened in a new tab",
  render: () => (
    <TextLink href="https://www.example.com" external nofollow>
      Seller&apos;s own page
    </TextLink>
  ),
};

export const Current: Example = {
  name: "The chosen one in a row of links",
  render: () => (
    <div className="flex flex-wrap gap-4">
      <TextLink href="/marketplace?sort=new" current>
        Newest
      </TextLink>
      <TextLink href="/marketplace?sort=price">Lowest price</TextLink>
    </div>
  ),
};

export const LongName: Example = {
  name: "A long car name",
  render: () => (
    <div className="max-w-[320px]">
      <TextLink href="/garage">{`Parts for the ${LONG_CAR_NAME}`}</TextLink>
    </div>
  ),
};

export const Press: Example = {
  name: "A link of its own beside a button, with a 40px press area",
  render: () => (
    <div className="flex items-center justify-between gap-2">
      <ButtonLink href="/sell">List a part</ButtonLink>
      <TextLink href="/garage" press>
        Manage →
      </TextLink>
    </div>
  ),
};
