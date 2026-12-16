import type { ReactNode } from "react";

import { Button, MobileActionBar } from "@/components/ui";

import type { Example, ExampleMeta } from "./types";

export default { title: "Dialogs and sheets/MobileActionBar", component: MobileActionBar } satisfies ExampleMeta;

/**
 * The bar is fixed to the bottom of the screen and only shows below 981px
 * (1024px with `wide`), where the page has no side column. Here a layout
 * containment box holds it, so it sits in this box instead of over the page.
 * At desktop widths it is hidden, as it is in the app.
 */
function InABox({ children }: { children: ReactNode }) {
  return <div className="relative h-24 w-full max-w-[420px] overflow-hidden [contain:layout]">{children}</div>;
}

export const Default: Example = {
  name: "A part's price and Buy now (phones only)",
  render: () => (
    <InABox>
      <MobileActionBar label="Buy the exhaust" totalLabel="Price" total="$1,895.00" ship="+ $45.00 shipping">
        <Button variant="live">Buy now</Button>
      </MobileActionBar>
    </InABox>
  ),
};

export const Wide: Example = {
  name: "Cart checkout, kept to 1024px",
  render: () => (
    <InABox>
      <MobileActionBar label="Checkout" total="$4,495.00" wide>
        <Button variant="live">Proceed to checkout</Button>
      </MobileActionBar>
    </InABox>
  ),
};

export const Tucked: Example = {
  name: "Tucked away while the page's own buttons are on screen",
  render: () => (
    <InABox>
      <MobileActionBar label="Purchase" testId="buy-bar-example" tucked totalLabel="Asking" total="$1,895" ship="+ $45 shipping">
        <Button variant="live">Buy now</Button>
      </MobileActionBar>
    </InABox>
  ),
};
