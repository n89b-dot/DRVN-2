import { Block, DataRow, SplitView, TextLink } from "@/components/ui";

import { LONG_NOTE } from "./fixtures";
import type { Example, ExampleMeta } from "./types";

export default {
  title: "Page frame/SplitView",
  component: SplitView,
  parameters: { layout: "fullscreen" },
} satisfies ExampleMeta;

export const Index: Example = {
  name: "Sections beside the open one",
  render: () => (
    <SplitView
      index={
        <nav className="grid gap-2">
          <TextLink href="#profile">Profile</TextLink>
          <TextLink href="#payouts">Payouts</TextLink>
          <TextLink href="#notifications">Notifications</TextLink>
        </nav>
      }
    >
      <Block>{LONG_NOTE}</Block>
    </SplitView>
  ),
};

export const Aside: Example = {
  name: "Lines beside the total",
  render: () => (
    <SplitView
      aside={
        <Block quiet>
          <DataRow label="Parts" value="$1,895.00" />
          <DataRow label="Shipping" value="$45.00" />
        </Block>
      }
    >
      <Block>{LONG_NOTE}</Block>
    </SplitView>
  ),
};
