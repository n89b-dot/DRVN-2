"use client";

import { useState } from "react";

import { Button, ResultNote } from "@/components/ui";

import type { Example, ExampleMeta } from "./types";

export default { title: "Notes and loading/ResultNote", component: ResultNote } satisfies ExampleMeta;

export const Default: Example = {
  name: "Done",
  render: () => <ResultNote ok="Offer sent to Kaito Nakamura." />,
};

export const Failed: Example = {
  name: "Failed",
  render: () => <ResultNote error="That didn’t send. Try again." />,
};

function RaisedByAnAction() {
  const [result, setResult] = useState<{ ok?: string; error?: string } | null>(null);
  return (
    <div className="grid justify-items-start gap-3">
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => setResult({ ok: "Question sent to the seller." })}>Send question</Button>
        <Button variant="ghost" onClick={() => setResult({ error: "Write a question before sending." })}>
          Send an empty one
        </Button>
        <Button variant="quiet" onClick={() => setResult(null)}>
          Clear
        </Button>
      </div>
      <ResultNote ok={result?.ok} error={result?.error} />
    </div>
  );
}

export const Raised: Example = {
  name: "Raised by an action (rises in, fades out)",
  render: () => <RaisedByAnAction />,
};
