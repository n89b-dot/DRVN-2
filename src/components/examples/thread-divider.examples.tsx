import { Message, MessageThread, ThreadDivider } from "@/components/ui";

import type { Example, ExampleMeta } from "./types";

export default { title: "Messages/ThreadDivider", component: ThreadDivider } satisfies ExampleMeta;

export const Default: Example = {
  name: "A day break between messages",
  render: () => (
    <MessageThread>
      <Message who="Tommy Okafor" when="2026-12-13T18:40:00Z" whenLabel="6:40 pm" body="Is the price firm?" />
      <ThreadDivider>Mon 14 Dec</ThreadDivider>
      <Message me who="You" when="2026-12-14T09:05:00Z" whenLabel="9:05 am" body="Make an offer and I will look at it tonight." />
    </MessageThread>
  ),
};

export const Today: Example = {
  name: "On its own",
  render: () => <ThreadDivider>Today</ThreadDivider>,
};
