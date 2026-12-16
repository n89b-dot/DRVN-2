"use client";

import { useCallback, useState } from "react";

import { Button, Toast } from "@/components/ui";

import type { Example, ExampleMeta } from "./types";

export default { title: "Notes and loading/Toast", component: Toast } satisfies ExampleMeta;

function ShowToast({ action, message }: { action: string; message: string }) {
  const [shown, setShown] = useState(0);
  const done = useCallback(() => setShown(0), []);
  return (
    <>
      <Button variant="ghost" onClick={() => setShown((n) => n + 1)}>
        {action}
      </Button>
      {shown > 0 && <Toast key={shown} message={message} onDone={done} />}
    </>
  );
}

export const Default: Example = {
  name: "A short confirmation",
  render: () => <ShowToast action="Save the exhaust" message="Saved to your parts" />,
};

export const LongMessage: Example = {
  name: "A long message",
  render: () => (
    <ShowToast
      action="Send the offer"
      message="Offer of $1,750.00 sent to Kaito Nakamura for the Akrapovič Slip-On Line titanium exhaust"
    />
  ),
};
