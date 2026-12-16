import { MessageBubble, MessageRun } from "@/components/ui";

import { LONG_NOTE, PHOTO } from "./fixtures";
import type { Example, ExampleMeta } from "./types";

export default { title: "Messages/MessageBubble", component: MessageBubble } satisfies ExampleMeta;

export const Default: Example = {
  name: "Text, theirs and yours",
  render: () => (
    <div className="grid gap-1">
      <MessageRun who="Kaito">
        <MessageBubble>{LONG_NOTE}</MessageBubble>
      </MessageRun>
      <MessageRun me who="You">
        <MessageBubble>Good to hear. Paying now.</MessageBubble>
      </MessageRun>
    </div>
  ),
};

export const Runs: Example = {
  name: "Runs of one, two and three, theirs and yours",
  render: () => (
    <div className="grid gap-4">
      <MessageRun who="Kaito">
        <MessageBubble>Still have it?</MessageBubble>
      </MessageRun>
      <MessageRun me who="You">
        <MessageBubble>Yes.</MessageBubble>
        <MessageBubble>{LONG_NOTE}</MessageBubble>
      </MessageRun>
      <MessageRun who="Kaito">
        <MessageBubble>Great.</MessageBubble>
        <MessageBubble>{LONG_NOTE}</MessageBubble>
        <MessageBubble>Could it ship Friday?</MessageBubble>
      </MessageRun>
      <MessageRun me who="You">
        <MessageBubble>{LONG_NOTE}</MessageBubble>
        <MessageBubble>Friday works.</MessageBubble>
        <MessageBubble>Paying now.</MessageBubble>
      </MessageRun>
    </div>
  ),
};

export const Photos: Example = {
  name: "Four photos and a line",
  render: () => (
    <div className="grid gap-1">
      <MessageRun who="Kaito">
        <MessageBubble
          photos={[PHOTO.exhaust, PHOTO.golfRRear, PHOTO.golfRSide, PHOTO.golfR]}
          photoAlt="Akrapovič exhaust"
        >
          On the car before I took it off.
        </MessageBubble>
      </MessageRun>
    </div>
  ),
};

export const PhotoOnly: Example = {
  name: "One photo, no text",
  render: () => (
    <div className="grid gap-1">
      <MessageRun me who="You">
        <MessageBubble photos={[PHOTO.golfRWheel]} photoAlt="My wheel arch" />
      </MessageRun>
    </div>
  ),
};
