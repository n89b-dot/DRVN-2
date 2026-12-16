import { MessageBubble, MessageRun, ThreadEvent } from "@/components/ui";

import type { Example, ExampleMeta } from "./types";

export default { title: "Messages/ThreadEvent", component: ThreadEvent } satisfies ExampleMeta;

export const Default: Example = {
  name: "An order event between messages",
  render: () => (
    <div className="grid gap-1">
      <MessageRun who="Kaito" when="2026-12-14T16:53:00Z" whenLabel="4:53 pm">
        <MessageBubble>Dropped it off this afternoon.</MessageBubble>
      </MessageRun>
      <ThreadEvent when="2026-12-14T16:55:00Z">
        <span>
          <b>Kaito</b> shipped the Akrapovič Slip-On Line titanium exhaust
        </span>
      </ThreadEvent>
    </div>
  ),
};

export const Live: Example = {
  name: "An offer that asks for your move",
  render: () => (
    <div className="grid gap-1">
      <ThreadEvent live when="2026-12-11T08:15:00Z">
        <span>
          <b>Kaito</b> countered $1,800.00
        </span>
      </ThreadEvent>
    </div>
  ),
};
