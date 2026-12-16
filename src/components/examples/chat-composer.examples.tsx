"use client";

import { useState } from "react";

import { ChatComposer, ResultNote } from "@/components/ui";

import type { Example, ExampleMeta } from "./types";

export default { title: "Messages/ChatComposer", component: ChatComposer } satisfies ExampleMeta;

/** The real composer with local state: type, press Enter (Shift+Enter for a
 *  new line), add a photo. Nothing is sent anywhere. */
function Composer({ initial = "", attach = true }: { initial?: string; attach?: boolean }) {
  const [value, setValue] = useState(initial);
  const [photos, setPhotos] = useState(0);
  const [note, setNote] = useState<string | null>(null);
  const photoLine = photos ? ` · ${photos} ${photos === 1 ? "photo" : "photos"} waiting` : "";
  return (
    <ChatComposer
      value={value}
      onValueChange={setValue}
      canSend={value.trim().length > 0 || photos > 0}
      onSend={() => {
        setNote("Nothing was sent: this is an example.");
        setValue("");
        setPhotos(0);
      }}
      placeholder="Message Kaito…"
      inputLabel="Message Kaito"
      onFiles={attach ? (picked) => setPhotos((n) => Math.min(4, n + picked.length)) : undefined}
      above={<span>About Buying · Akrapovič Slip-On Line titanium exhaust{photoLine}</span>}
      below={<ResultNote ok={note} />}
    />
  );
}

export const Default: Example = {
  name: "Empty",
  render: () => <Composer />,
};

export const Ready: Example = {
  name: "Ready to send",
  render: () => <Composer initial="Could you send a photo of the flange before you pack it?" />,
};

export const Busy: Example = {
  name: "Sending",
  render: () => (
    <ChatComposer
      value="Paid. Thanks for holding it until Friday."
      onValueChange={() => {}}
      onSend={() => {}}
      canSend
      pending
      placeholder="Message Kaito…"
      inputLabel="Message Kaito"
      onFiles={() => {}}
    />
  ),
};

export const NoPhotos: Example = {
  name: "Photos turned off",
  render: () => (
    <ChatComposer
      value=""
      onValueChange={() => {}}
      onSend={() => {}}
      canSend={false}
      placeholder="Message Marisol…"
      inputLabel="Message Marisol"
      onFiles={() => {}}
      attachDisabled
      attachLabel="Four photos already waiting"
    />
  ),
};
