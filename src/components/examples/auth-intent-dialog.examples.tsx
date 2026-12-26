"use client";

import { useState } from "react";

import { AuthIntentDialog, Button } from "@/components/ui";

import type { Example, ExampleMeta } from "./types";

export default { title: "Dialogs and sheets/AuthIntentDialog", component: AuthIntentDialog } satisfies ExampleMeta;

type Intent = "offer" | "save" | "follow" | "sell" | "message" | "ask" | "report";

/**
 * Sign in and Create account are real links to /login and /signup, carrying
 * a return to this page. Nothing else happens.
 */
function OpenAuth({ intent, button }: { intent: Intent; button: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="ghost" onClick={() => setOpen(true)}>
        {button}
      </Button>
      <AuthIntentDialog
        open={open}
        onClose={() => setOpen(false)}
        intent={intent}
        subject={intent === "save" ? "part" : undefined}
        returnPath="/docs/components"
        resume={intent !== "sell"}
      />
    </>
  );
}

export const Default: Example = {
  name: "Make an offer",
  render: () => <OpenAuth intent="offer" button="Make an offer" />,
};

export const Save: Example = {
  name: "Save a part",
  render: () => <OpenAuth intent="save" button="Save the exhaust" />,
};

export const Follow: Example = {
  name: "Follow a seller",
  render: () => <OpenAuth intent="follow" button="Follow Kaito Nakamura" />,
};

export const Sell: Example = {
  name: "List a part",
  render: () => <OpenAuth intent="sell" button="List a part" />,
};

export const Message: Example = {
  name: "Message the seller",
  render: () => <OpenAuth intent="message" button="Message seller" />,
};

export const Ask: Example = {
  name: "Ask a question",
  render: () => <OpenAuth intent="ask" button="Ask a question" />,
};

export const Report: Example = {
  name: "Report something",
  render: () => <OpenAuth intent="report" button="Report this listing" />,
};
