import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("./actions", () => ({ markAllNotificationsRead: vi.fn(), markUnlinkedNoticesRead: vi.fn() }));

import { noticeDays } from "./notice-days";
import { NotificationsView, notificationsHref, type NoticeView, type NotificationsViewProps } from "./notifications-view";

const now = new Date("2026-12-16T15:00:00Z");
const rows: NoticeView[] = [
  { id: "a", title: "New offer on Akrapovič exhaust", body: "$8,100.00 from Lena Park", href: "/offers/1", read_at: null, created_at: "2026-12-16T14:02:00Z" },
  { id: "b", title: "Marisol Vega followed you", body: null, href: "/u/marisol", read_at: "2026-12-15T10:00:00Z", created_at: "2026-12-15T09:15:00Z" },
  { id: "c", title: "Thanks — we reviewed your report", body: "We took down the listing you reported.", href: null, read_at: null, created_at: "2026-12-04T10:00:00Z" },
];
const base: NotificationsViewProps = {
  show: "all",
  page: 1,
  days: noticeDays(rows, now, "UTC"),
  failed: false,
  nothingEver: false,
  hasMore: false,
  unreadTotal: 2,
  unlinkedUnread: ["c"],
  timeZone: "UTC",
};
const draw = (over: Partial<NotificationsViewProps> = {}) => renderToStaticMarkup(<NotificationsView {...base} {...over} />);

describe("Notifications (7.2d)", () => {
  it("says the statement once as the h1, with Mark all as read only while something is unread", () => {
    const html = draw();
    expect(html.match(/<h1/g)).toHaveLength(1);
    expect(html).toContain("<strong>While</strong> you were away.");
    expect(html).toContain("Mark all as read");
    expect(draw({ unreadTotal: 0 })).not.toContain("Mark all as read");
    // No count on the head or the chips.
    expect(html).not.toMatch(/\d+ unread|\d+ new/);
  });

  it("draws one row of four filters and the list grouped by day", () => {
    const html = draw();
    expect(html.match(/role="group"/g)).toHaveLength(1);
    for (const chip of ["Everything", "Unread", "Buying &amp; selling", "People"]) expect(html).toContain(chip);
    expect(html.indexOf(">Today<")).toBeLessThan(html.indexOf(">Yesterday<"));
    expect(html.indexOf(">Yesterday<")).toBeLessThan(html.indexOf(">Earlier<"));
    expect(html).toContain(">4 Dec<");
    // Only the very last row has no line under it.
    expect(html.match(/noticerow--last/g)).toHaveLength(1);
    expect(html.lastIndexOf("noticerow--last")).toBeGreaterThan(html.indexOf(">Earlier<"));
  });

  it("marks unread with the red dot named unread; a linked row opens through the read receipt, without prefetching", () => {
    const html = draw();
    expect(html.match(/aria-label="unread"/g)).toHaveLength(2);
    expect(html).toContain('href="/notifications/open/a"');
    expect(html).not.toContain('href="/offers/1"');
    // The notice with no link is plain text.
    expect(html).not.toContain('href="/notifications/open/c"');
  });

  it("says Choose what notifies you once: the foot, or the empty state's button when nothing ever came", () => {
    expect(draw().match(/Choose what notifies you/g)).toHaveLength(1);
    const empty = draw({ nothingEver: true, days: [] });
    expect(empty.match(/Choose what notifies you/g)).toHaveLength(1);
    expect(empty).toContain("You&#x27;re all caught up");
    expect(empty).toContain("Offers, sales and questions on your parts, new followers and saved-search matches land here.");
    expect(empty).not.toContain('role="group"');
  });

  it("says a filter with nothing in it in words", () => {
    expect(draw({ show: "unread", days: [] })).toContain("Nothing unread. Everything else is under Everything.");
  });

  it("says a failed read, with Try again on the same choice, and no Mark all", () => {
    const html = draw({ failed: true, show: "marketplace", page: 2, days: [] });
    expect(html).toContain("We couldn&#x27;t load your notifications");
    expect(html).toContain('href="/notifications?section=marketplace&amp;page=2"');
    expect(html).not.toContain("Mark all as read");
    expect(html).not.toContain('role="group"');
  });

  it("offers to open a notice again when its read receipt failed, only for an id", () => {
    const id = "6f1c1f5e-8a7b-4c1d-9e2f-0a1b2c3d4e5f";
    const html = draw({ notice: "read_failed", noticeId: id });
    expect(html).toContain("That notification is still unread");
    expect(html).toContain(`href="/notifications/open/${id}"`);
    expect(draw({ notice: "read_failed", noticeId: "../x" })).not.toContain("Open it again</a>");
  });

  it("builds each choice's query on its own: a kind never carries Unread", () => {
    expect(notificationsHref("all")).toBe("/notifications");
    expect(notificationsHref("unread")).toBe("/notifications?filter=unread");
    expect(notificationsHref("engagement", 3)).toBe("/notifications?section=engagement&page=3");
  });
});
