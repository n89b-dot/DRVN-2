"use client";

import { useState, type ReactNode } from "react";

import { Rv } from "@/components/livesheet";
import { Button, ListingCard, PageHead } from "@/components/ui";

import { LISTINGS } from "./fixtures";
import type { Example, ExampleMeta } from "./types";

export default { title: "Page frame/Rv", component: Rv } satisfies ExampleMeta;

/** A reveal plays once; "Play again" draws it afresh so it can be watched. */
function Replay({ children }: { children: (run: number) => ReactNode }) {
  const [run, setRun] = useState(0);
  return (
    <div className="grid gap-4">
      <div>
        <Button variant="ghost" onClick={() => setRun((n) => n + 1)}>
          Play again
        </Button>
      </div>
      {children(run)}
    </div>
  );
}

function Staggered() {
  return (
    <Replay>
      {(run) => (
        <div role="list" className="grid grid-cols-2 gap-2 md:grid-cols-3">
          {[LISTINGS.wheels, LISTINGS.exhaust, LISTINGS.intake].map((listing, index) => (
            <Rv key={`${run}-${listing.id}`} stagger={index}>
              <ListingCard variant="shopping" listing={listing} />
            </Rv>
          ))}
        </div>
      )}
    </Replay>
  );
}

function Single() {
  return (
    <Replay>
      {(run) => (
        <Rv key={run}>
          <PageHead eyebrow="Selling" title="Your shop" sub="Two offers are waiting on you." />
        </Rv>
      )}
    </Replay>
  );
}

export const Default: Example = {
  name: "Three parts arriving one after another",
  render: () => <Staggered />,
};

export const OneBlock: Example = {
  name: "One block",
  render: () => <Single />,
};

export const Immediate: Example = {
  name: "Immediate: a page's leading part, drawn settled",
  render: () => (
    <div className="max-w-[280px]" role="list">
      <Rv immediate>
        <ListingCard variant="shopping" listing={LISTINGS.exhaust} eager />
      </Rv>
    </div>
  ),
};
