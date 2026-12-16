import { Badge, Message, MessageThread, ThreadDivider } from "@/components/ui";

import type { Example, ExampleMeta } from "./types";

export default { title: "Messages/MessageThread", component: MessageThread } satisfies ExampleMeta;

export const Default: Example = {
  name: "Questions on a listing, by day",
  render: () => (
    <div className="max-w-[560px]">
      <MessageThread>
        <ThreadDivider>Sun 13 Dec</ThreadDivider>
        <Message
          who="Tommy Okafor"
          when="2026-12-13T18:40:00Z"
          whenLabel="6:40 pm"
          body="Will this fit a 2019 Volkswagen Golf R with the factory valves?"
        />
        <ThreadDivider>Mon 14 Dec</ThreadDivider>
        <Message
          me
          who="Kaito Nakamura"
          whoEnd={<Badge tone="ok" className="ml-2">Seller</Badge>}
          when="2026-12-14T09:05:00Z"
          whenLabel="9:05 am"
          body="It came off mine, a 2019 Golf R. The valve plugs are in the box."
        />
      </MessageThread>
    </div>
  ),
};

export const Live: Example = {
  name: "A live thread, still empty",
  render: () => (
    <div className="grid gap-2">
      <MessageThread live label="Conversation with your agent" />
      <p>The log is mounted and named before the first reply, so that reply is announced.</p>
    </div>
  ),
};
