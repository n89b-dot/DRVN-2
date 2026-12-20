import { AppShell, PageFrame, PageHead } from "@/components/ui";

import { LONG_NOTE } from "./fixtures";
import type { Example, ExampleMeta } from "./types";

/**
 * The whole frame: rail (signed in, desktop), top bar, page column and the
 * phone's bottom bar. The rail and bottom bar are fixed to the screen in the
 * app, so each example sits in a box that holds them (`contain: paint`)
 * instead of covering the docs page. Counts are fixed; no session is read.
 *
 * Pressing in here is not all inert: the rail toggle and the theme switch
 * write their own preference cookies (`ls-rail`, `ls-theme`) for this
 * browser, typing in the search asks `/api/search/suggest`, and the
 * signed-in bar's index menu holds a real Sign out form that posts to
 * `/logout`.
 *
 * One example only: the frame carries the page's `id="main"` and skip link,
 * which may appear once on a page. The signed-out and folded states are in
 * LivesheetBar's examples and the rail's own toggle.
 */
export default {
  title: "Page frame/AppShell",
  component: AppShell,
  parameters: { layout: "fullscreen" },
} satisfies ExampleMeta;

function Page({ title, sub }: { title: string; sub: string }) {
  return (
    <PageFrame width="wide" className="pb-6">
      <PageHead eyebrow="Home" title={title} sub={sub} />
      <p>{LONG_NOTE}</p>
    </PageFrame>
  );
}

export const Default: Example = {
  name: "Signed in, with something waiting: 2 in the cart, 3 notices, 2 offers, 4 unread conversations",
  render: () => (
    <div className="relative h-[560px] overflow-hidden [contain:paint]">
      <AppShell
        signedIn
        initialNight={false}
        initialRailOpen
        cartCount={2}
        unreadCount={3}
        offersCount={2}
        messagesCount={4}
      >
        <Page title="Parts for your cars" sub="New parts for the 2019 Volkswagen Golf R and the 2019 Alfa Romeo Giulia Quadrifoglio." />
      </AppShell>
    </div>
  ),
};
