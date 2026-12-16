import { ConversationRow, DealChip } from "@/components/commerce";

import { MEMBERS } from "./fixtures";
import type { Example, ExampleMeta } from "./types";

export default { title: "Messages/ConversationRow", component: ConversationRow } satisfies ExampleMeta;

export const Default: Example = {
  name: "Open, unread, and quiet",
  render: () => (
    <div className="grid max-w-[360px] gap-1">
      <ConversationRow
        href="#kaito"
        active
        name={MEMBERS.kaito.name}
        avatar={MEMBERS.kaito.avatar_url}
        when="2026-12-14T16:56:00Z"
        whenLabel="1d"
        preview="Dropped off at the depot. Tracking is on the order."
        deals={<DealChip side="buying" title="Akrapovič exhaust" label="On its way" tone="ok" />}
      />
      <ConversationRow
        href="#marisol"
        name={MEMBERS.marisol.name}
        avatar={MEMBERS.marisol.avatar_url}
        when="2026-12-15T08:20:00Z"
        whenLabel="2h"
        preview="Do you still want the TE37s? I can hold them until Friday."
        unread={2}
        deals={<DealChip side="buying" title="Volk Racing TE37 18x9.5" label="Your offer" />}
      />
      <ConversationRow
        href="#tommy"
        name={MEMBERS.tommy.name}
        avatar={MEMBERS.tommy.avatar_url}
        when="2026-12-09T12:00:00Z"
        whenLabel="6d"
        preview="You: Thanks, enjoy the seats."
      />
    </div>
  ),
};

export const ManyDeals: Example = {
  name: "Two deals with one person",
  render: () => (
    <div className="max-w-[360px]">
      <ConversationRow
        href="#tommy"
        name={MEMBERS.tommy.name}
        when="2026-12-15T09:02:00Z"
        whenLabel="1h"
        preview="Could you wrap the bolster edges when you pack them? The intake can wait until next month."
        unread={1}
        deals={
          <>
            <DealChip side="selling" title="Recaro Pole Position seats" label="Ship it" tone="move" />
            <DealChip side="selling" title="Alfa Romeo carbon intake housing" label="Offer open" tone="move" />
          </>
        }
      />
    </div>
  ),
};
