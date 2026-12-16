import { Badge, Message, MessageThread } from "@/components/ui";

import { LONG_NOTE } from "./fixtures";
import type { Example, ExampleMeta } from "./types";

export default { title: "Messages/Message", component: Message } satisfies ExampleMeta;

export const Default: Example = {
  name: "A question and the seller's answer",
  render: () => (
    <MessageThread>
      <Message
        who="Tommy Okafor"
        when="2026-12-14T15:02:00Z"
        whenLabel="3:02 pm"
        body="Do the TE37s come with the centre caps and lug nuts?"
      />
      <Message
        me
        who="Marisol Reyes"
        whoEnd={<Badge tone="ok" className="ml-2">Seller</Badge>}
        when="2026-12-14T15:20:00Z"
        whenLabel="3:20 pm"
        body="Centre caps yes, lug nuts no. All four caps are in the photos."
      />
    </MessageThread>
  ),
};

export const WithMeta: Example = {
  name: "Still sending, with a long body",
  render: () => (
    <MessageThread>
      <Message
        who="Kaito Nakamura"
        whoEnd={<Badge tone="ok" className="ml-2">Seller</Badge>}
        body={LONG_NOTE}
        meta="Sending…"
      />
    </MessageThread>
  ),
};
