import { ConversationHead, ConversationRow } from "@/components/commerce";
import { Block, DataRow, EmptyState, SplitView, TextLink } from "@/components/ui";

import { LONG_NOTE, MEMBERS } from "./fixtures";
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

const PEOPLE = (
  <div className="grid gap-1">
    <ConversationRow href="#kaito" active name={MEMBERS.kaito.name} avatar={null} when="2026-12-14T16:56:00Z" whenLabel="1d" preview="Dropped off at the depot." />
    <ConversationRow href="#marisol" name={MEMBERS.marisol.name} avatar={null} when="2026-12-15T08:20:00Z" whenLabel="2h" preview="I can hold them until Friday." unread={2} />
  </div>
);

export const InboxList: Example = {
  name: "A list beside nothing open yet: on a phone only the list shows",
  render: () => (
    <SplitView show="list" paneLabel="Conversation" inbox={PEOPLE}>
      <EmptyState icon="comment" title="Pick someone to talk to">
        Each conversation is one person.
      </EmptyState>
    </SplitView>
  ),
};

export const InboxDetail: Example = {
  name: "A list beside the one open: on a phone only the pane shows, with the way back",
  render: () => (
    <SplitView show="detail" paneLabel={`Conversation with ${MEMBERS.kaito.name}`} back={{ href: "#messages", label: "Messages" }} inbox={PEOPLE}>
      <ConversationHead name={MEMBERS.kaito.name} sub="@kaito · 1 deal with you" />
      <Block>{LONG_NOTE}</Block>
    </SplitView>
  ),
};

export const InboxPeek: Example = {
  name: "Peek: the newest open beside the list on a wide screen; on a phone only the list shows",
  render: () => (
    <SplitView
      show="list"
      peek
      paneLabel={`Conversation with ${MEMBERS.kaito.name}`}
      inbox={
        <div className="grid gap-1">
          <ConversationRow href="#kaito" active peek name={MEMBERS.kaito.name} avatar={null} when="2026-12-14T16:56:00Z" whenLabel="1d" preview="Dropped off at the depot." />
          <ConversationRow href="#marisol" name={MEMBERS.marisol.name} avatar={null} when="2026-12-13T08:20:00Z" whenLabel="2d" preview="I can hold them until Friday." />
        </div>
      }
    >
      <ConversationHead name={MEMBERS.kaito.name} sub="@kaito · 1 deal with you" />
      <Block>{LONG_NOTE}</Block>
    </SplitView>
  ),
};
