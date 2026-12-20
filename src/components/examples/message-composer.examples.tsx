"use client";

import { useState } from "react";

import { MessageComposer } from "@/components/ui";

import type { Example, ExampleMeta } from "./types";

export default { title: "Messages/MessageComposer", component: MessageComposer } satisfies ExampleMeta;

/** Local state only: Send clears the field and nothing is sent anywhere. */
function AskBox({ block = false }: { block?: boolean }) {
  const [value, setValue] = useState("");
  return (
    <MessageComposer
      action={() => setValue("")}
      hidden={{ listing_id: "listing-wheels" }}
      placeholder="Ask Marisol about the TE37 wheels"
      inputLabel="Ask the seller a question"
      value={value}
      onChange={(event) => setValue(event.target.value)}
      maxLength={500}
      block={block}
      sendLabel="Ask"
      pendingLabel="Asking…"
    />
  );
}

export const Default: Example = {
  name: "The reply row",
  render: () => <AskBox />,
};

export const Block: Example = {
  name: "The ask box on a listing",
  render: () => <AskBox block />,
};

export const Busy: Example = {
  name: "Sending, with a contained button",
  render: () => (
    <MessageComposer
      action={() => {}}
      placeholder="Reply to Tommy"
      inputLabel="Reply to Tommy"
      value="Centre caps yes, lug nuts no."
      onChange={() => {}}
      pending
      ghost={false}
    />
  ),
};
