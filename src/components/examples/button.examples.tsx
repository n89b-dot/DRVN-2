import { Button } from "@/components/ui";

import type { Example, ExampleMeta } from "./types";

export default { title: "Actions/Button", component: Button } satisfies ExampleMeta;

export const Default: Example = {
  name: "Every variant",
  render: () => (
    <div className="flex flex-wrap items-center gap-3">
      <Button variant="live">Buy now</Button>
      <Button>Make an offer</Button>
      <Button variant="ghost">Message seller</Button>
      <Button variant="destructive">Cancel order</Button>
      <Button variant="quiet">Remove</Button>
      <Button variant="quiet-destructive">Delete draft</Button>
    </div>
  ),
};

export const States: Example = {
  name: "Busy and disabled",
  render: () => (
    <div className="flex flex-wrap items-center gap-3">
      <Button variant="live" loading pendingLabel="Sending offer…">
        Send offer
      </Button>
      <Button disabled>Sold</Button>
    </div>
  ),
};

export const LongLabel: Example = {
  name: "A long label on a phone",
  render: () => (
    <div className="max-w-[320px]">
      <Button className="w-full">Ask about the 2019 Alfa Romeo Giulia Quadrifoglio intake</Button>
    </div>
  ),
};

export const Large: Example = {
  name: "Large, a page's one main action (56px), beside the standard size",
  render: () => (
    <div className="flex flex-wrap items-center gap-3">
      <Button size="l" variant="live">
        Buy now
      </Button>
      <Button size="l">Add to cart</Button>
      <Button>Make an offer</Button>
    </div>
  ),
};

export const Small: Example = {
  name: "Small, beside larger words",
  render: () => (
    <div className="flex flex-wrap items-center gap-3">
      <Button size="s">Clear</Button>
      <Button size="s" variant="ghost">
        Undo
      </Button>
      <Button>Make an offer</Button>
    </div>
  ),
};
