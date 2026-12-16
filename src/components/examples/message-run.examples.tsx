import { MessageBubble, MessageRun } from "@/components/ui";

import { PHOTO } from "./fixtures";
import type { Example, ExampleMeta } from "./types";

export default { title: "Messages/MessageRun", component: MessageRun } satisfies ExampleMeta;

export const Default: Example = {
  name: "Theirs and yours",
  render: () => (
    <div className="grid gap-1">
      <MessageRun who="Kaito" when="2026-12-14T16:53:00Z" whenLabel="4:53 pm" about="Akrapovič exhaust">
        <MessageBubble>Packed and dropped off. The clamps and gaskets are in the small box.</MessageBubble>
      </MessageRun>
      <MessageRun me who="You" when="2026-12-14T17:02:00Z" whenLabel="5:02 pm" about="Akrapovič exhaust" foot="Seen">
        <MessageBubble>Thanks. I will check it over the day it lands.</MessageBubble>
        <MessageBubble>Fitting it to my Golf R that weekend.</MessageBubble>
      </MessageRun>
    </div>
  ),
};

export const Photos: Example = {
  name: "Photos, no about tag",
  render: () => (
    <div className="grid gap-1">
      <MessageRun who="Marisol" when="2026-12-14T11:10:00Z" whenLabel="11:10 am">
        <MessageBubble photos={[PHOTO.wheels, PHOTO.golfRWheel]} photoAlt="TE37 inner barrel">
          The inner barrels, as you asked.
        </MessageBubble>
      </MessageRun>
    </div>
  ),
};

export const Sending: Example = {
  name: "Still sending",
  render: () => (
    <div className="grid gap-1">
      <MessageRun me who="You" foot="Sending…">
        <MessageBubble>Would you take $2,400.00 for the set?</MessageBubble>
      </MessageRun>
    </div>
  ),
};
