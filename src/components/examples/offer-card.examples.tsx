import { OfferCard } from "@/components/commerce";
import { Button, MessageBubble, MessageRun, ThreadDivider, ThreadEvent } from "@/components/ui";

import type { Example, ExampleMeta } from "./types";

export default { title: "Buying and selling/OfferCard", component: OfferCard } satisfies ExampleMeta;

export const Default: Example = {
  name: "A counter that is yours to decide",
  render: () => (
    <div className="max-w-[460px]">
      <OfferCard
        eyebrow="Kaito countered · Akrapovič exhaust"
        amount="$1,800.00"
        note="You offered $1,700.00. Decide by Sat 12 Dec. 2 of 3 offers left."
        move
      >
        <div className="flex flex-wrap gap-2">
          <Button variant="live" onClick={() => {}}>
            Accept $1,800.00
          </Button>
          <Button variant="ghost" onClick={() => {}}>
            Counter back
          </Button>
          <Button variant="quiet" onClick={() => {}}>
            Withdraw offer
          </Button>
        </div>
      </OfferCard>
    </div>
  ),
};

export const Waiting: Example = {
  name: "Waiting on the seller",
  render: () => (
    <div className="max-w-[460px]">
      <OfferCard
        eyebrow="Your offer · Volk Racing TE37 18x9.5 +38, set of four"
        amount="$2,400.00"
        note="Waiting on Marisol. It expires Thu 17 Dec."
      >
        <Button variant="quiet" onClick={() => {}}>
          Withdraw offer
        </Button>
      </OfferCard>
    </div>
  ),
};

export const Block: Example = {
  name: "Full width on the offer page",
  render: () => (
    <OfferCard block eyebrow="Offer from Tommy · Recaro Pole Position bucket seats, pair" amount="$880.00" note="Answer by Wed 16 Dec." move>
      <div className="flex flex-wrap gap-2">
        <Button variant="live" onClick={() => {}}>
          Accept $880.00
        </Button>
        <Button variant="ghost" onClick={() => {}}>
          Counter
        </Button>
        <Button variant="ghost" onClick={() => {}}>
          Pass
        </Button>
      </div>
    </OfferCard>
  ),
};

export const InConversation: Example = {
  name: "In a conversation: the offer, then the order",
  render: () => (
    <div className="grid max-w-[640px] gap-1">
      <ThreadDivider>Thu 10 Dec</ThreadDivider>
      <MessageRun me who="You" when="2026-12-10T19:30:00Z" whenLabel="7:30 pm" about="Akrapovič exhaust">
        <MessageBubble>Would you take $1,700.00? I can pay tonight.</MessageBubble>
      </MessageRun>
      <ThreadEvent when="2026-12-10T19:31:00Z">
        <span>
          <b>You</b> offered $1,700.00
        </span>
      </ThreadEvent>
      <ThreadEvent live when="2026-12-11T08:15:00Z">
        <span>
          <b>Kaito</b> countered $1,800.00 · via agent
        </span>
      </ThreadEvent>
      <OfferCard eyebrow="Kaito countered · Akrapovič exhaust" amount="$1,800.00" note="You offered $1,700.00. Decide by Sat 12 Dec." move>
        <Button variant="live" onClick={() => {}}>
          Accept $1,800.00
        </Button>
      </OfferCard>
      <ThreadDivider>Mon 14 Dec</ThreadDivider>
      <ThreadEvent when="2026-12-14T16:55:00Z">
        <span>
          <b>Kaito</b> shipped the Akrapovič Slip-On Line titanium exhaust
        </span>
      </ThreadEvent>
      <MessageRun who="Kaito" when="2026-12-14T16:56:00Z" whenLabel="4:56 pm" about="Akrapovič exhaust">
        <MessageBubble>Dropped off at the depot. Tracking is on the order.</MessageBubble>
      </MessageRun>
    </div>
  ),
};
