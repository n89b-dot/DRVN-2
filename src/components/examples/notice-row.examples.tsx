import { NoticeRow } from "@/components/ui";

import type { Example, ExampleMeta } from "./types";

export default { title: "Cards and rows/NoticeRow", component: NoticeRow } satisfies ExampleMeta;

export const Default: Example = {
  name: "Unread, then read: the dot on the title's line, the time on the right",
  render: () => (
    <div className="max-w-[720px]">
      <NoticeRow href="#offer" unread title="New offer on Akrapovič Evolution titanium exhaust" body="$8,100.00 from Lena Park" when="2:02 PM" />
      <NoticeRow href="#follower" title="Marisol Vega followed you" when="9:40 AM" last />
    </div>
  ),
};

export const NoLink: Example = {
  name: "No link: a report's outcome is plain text",
  render: () => (
    <div className="max-w-[720px]">
      <NoticeRow title="Thanks — we reviewed your report" body="We took down the listing you reported." when="Dec 4" />
    </div>
  ),
};

export const Long: Example = {
  name: "A long title wraps beside its time; the dot stays on the first line",
  render: () => (
    <div className="max-w-[340px]">
      <NoticeRow
        href="#question"
        unread
        title="Lena Park asked about your part"
        body="Do these fit the 2019 Performante Spyder? The rear valve looks different in the photos."
        when="9:15 AM"
      />
    </div>
  ),
};
