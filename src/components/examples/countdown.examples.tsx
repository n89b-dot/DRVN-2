"use client";

import { useState } from "react";

import { Countdown, LiveDim } from "@/components/livesheet";

import type { Example, ExampleMeta } from "./types";

export default { title: "Facts and states/Countdown", component: Countdown } satisfies ExampleMeta;

/**
 * Countdown reads the clock itself: the server draws "—" and the browser
 * draws the time left once it has mounted (the component suppresses the
 * hydration warning for that one text node). The running example fixes its
 * expiry two hours after the page opened, so it always starts near 2:00:00.
 */
function OfferLapsesInTwoHours() {
  const [expiresAt] = useState(() => Date.now() + 2 * 60 * 60 * 1000);
  return <Countdown expiresAt={expiresAt} />;
}

export const Default: Example = {
  name: "Running: an offer that lapses in two hours",
  render: () => <OfferLapsesInTwoHours />,
};

export const Lapsed: Example = {
  name: "Lapsed: a fixed expiry in the past reads 00:00",
  render: () => <Countdown expiresAt="2026-12-01T12:00:00Z" />,
};

export const OnAMeasuredLine: Example = {
  name: "On a measured line, as the offers tile uses it",
  render: () => (
    <div className="max-w-[320px]">
      <LiveDim label="Oldest offer lapses in" value={<OfferLapsesInTwoHours />} live />
    </div>
  ),
};
