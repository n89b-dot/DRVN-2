import { LivesheetBar } from "@/components/ui";

import type { Example, ExampleMeta } from "./types";

/**
 * The top bar on its own, with fixed counts. Each bar sits in its own box so
 * its sticky edge only holds inside that box.
 *
 * Not all inert: the theme switch writes the `ls-theme` cookie for this
 * browser, typing in the search asks `/api/search/suggest`, and the signed-in
 * index menu (phone widths) holds a real Sign out form that posts to `/logout`.
 */
export default {
  title: "Page frame/LivesheetBar",
  component: LivesheetBar,
  parameters: { layout: "fullscreen" },
} satisfies ExampleMeta;

export const Default: Example = {
  name: "Signed in, with something waiting: 2 in the cart, 3 notices, 2 offers, 4 unread conversations",
  render: () => (
    <div>
      <LivesheetBar signedIn cartCount={2} unreadCount={3} offersCount={2} messagesCount={4} />
    </div>
  ),
};

export const SignedInQuiet: Example = {
  name: "Signed in, nothing waiting",
  render: () => (
    <div>
      <LivesheetBar signedIn />
    </div>
  ),
};

export const SignedOut: Example = {
  name: "Signed out, one part in the cart: Cart is the only icon",
  render: () => (
    <div>
      <LivesheetBar signedIn={false} cartCount={1} />
    </div>
  ),
};
