import { beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ markNotificationRead: vi.fn() }));
vi.mock("../../actions", () => ({ markNotificationRead: mocks.markNotificationRead }));

import { GET } from "./route";

beforeEach(() => vi.clearAllMocks());

it("redirects to the notification destination only after a successful read receipt", async () => {
  mocks.markNotificationRead.mockResolvedValue({ href: "/orders/order-1" });
  const response = await GET(new Request("https://drvn.test/notifications/open/notice-1"), { params: Promise.resolve({ id: "notice-1" }) });
  expect(response.headers.get("location")).toBe("/orders/order-1");
});

it("returns to notifications with failure feedback when the read receipt was not saved", async () => {
  mocks.markNotificationRead.mockResolvedValue({ error: "write_failed" });
  const response = await GET(new Request("https://drvn.test/notifications/open/notice-1"), { params: Promise.resolve({ id: "notice-1" }) });
  expect(response.headers.get("location")).toBe("/notifications?notice=read_failed&id=notice-1");
});

it("opens the list, read, when the notice points at a post page that no longer exists", async () => {
  mocks.markNotificationRead.mockResolvedValue({ href: "/cars/rx7-fd/activity/post-1#comment-2" });
  const response = await GET(new Request("https://drvn.test/notifications/open/notice-1"), { params: Promise.resolve({ id: "notice-1" }) });
  expect(mocks.markNotificationRead).toHaveBeenCalledWith("notice-1");
  expect(response.headers.get("location")).toBe("/notifications");
});

it("sends the reader on with a relative address, so a different server origin never drops their session", async () => {
  mocks.markNotificationRead.mockResolvedValue({ href: "/offers" });
  const response = await GET(new Request("http://localhost:3000/notifications/open/notice-1"), { params: Promise.resolve({ id: "notice-1" }) });
  expect(response.status).toBe(303);
  expect(response.headers.get("location")).toBe("/offers");
});
