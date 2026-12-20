"use client";

import { useState } from "react";

import { ChatComposer, ResultNote, type ChatPhoto } from "@/components/ui";

import { PHOTO } from "./fixtures";

import type { Example, ExampleMeta } from "./types";

export default { title: "Messages/ChatComposer", component: ChatComposer } satisfies ExampleMeta;

/** The real composer with local state: type, press Enter (Shift+Enter for a
 *  new line), add a photo. Nothing is sent anywhere. */
function Composer({ initial = "", attach = true, quiet = false }: { initial?: string; attach?: boolean; quiet?: boolean }) {
  const [value, setValue] = useState(initial);
  const [photos, setPhotos] = useState<ChatPhoto[]>([]);
  const [note, setNote] = useState<string | null>(null);
  return (
    <ChatComposer
      value={value}
      onValueChange={setValue}
      canSend={value.trim().length > 0 || photos.length > 0}
      onSend={() => {
        setNote("Nothing was sent: this is an example.");
        setValue("");
        setPhotos([]);
      }}
      placeholder="Message Kaito…"
      inputLabel="Message Kaito"
      quiet={quiet}
      onFiles={
        attach
          ? (picked) =>
              setPhotos((now) =>
                [...now, ...picked.map((_, i) => ({ id: `${now.length + i}`, preview: PHOTO.exhaust, ready: true }))].slice(0, 4),
              )
          : undefined
      }
      topic="About Buying · Akrapovič Slip-On Line titanium exhaust"
      photos={photos}
      onRemovePhoto={(id) => setPhotos((now) => now.filter((p) => p.id !== id))}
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

export const PhotosWaiting: Example = {
  name: "Two photos waiting, one still uploading",
  render: () => (
    <ChatComposer
      value="Here's the flange."
      onValueChange={() => {}}
      onSend={() => {}}
      canSend
      placeholder="Message Kaito…"
      inputLabel="Message Kaito"
      onFiles={() => {}}
      topic="About Buying · Akrapovič Slip-On Line titanium exhaust"
      photos={[
        { id: "a", preview: PHOTO.exhaust, ready: true },
        { id: "b", preview: PHOTO.wheels, ready: false },
      ]}
      onRemovePhoto={() => {}}
    />
  ),
};

export const Quiet: Example = {
  name: "Send is grey: an offer waiting on a decision is the view's black button",
  render: () => <Composer initial="Can you do $1,250?" quiet />,
};
