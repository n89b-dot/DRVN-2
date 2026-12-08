import { describe, expect, it } from "vitest";

import { notificationDestination } from "./destination";

describe("notificationDestination", () => {
  it("keeps an address on a page that exists", () => {
    expect(notificationDestination("/listings/abc")).toBe("/listings/abc");
    expect(notificationDestination("/cars/rx7-fd")).toBe("/cars/rx7-fd");
    expect(notificationDestination("/cars/rx7-fd?tab=gallery")).toBe("/cars/rx7-fd?tab=gallery");
    expect(notificationDestination("/u/kaito")).toBe("/u/kaito");
    expect(notificationDestination("/orders/123#messages")).toBe("/orders/123#messages");
  });

  it("opens the list for a notice about a post, whose page is gone", () => {
    expect(notificationDestination("/posts/9f1c")).toBe("/notifications");
    expect(notificationDestination("/posts/9f1c#comment-4")).toBe("/notifications");
    expect(notificationDestination("/cars/rx7-fd/activity/9f1c")).toBe("/notifications");
    expect(notificationDestination("/cars/rx7-fd/activity/9f1c?reply=1#comment-4")).toBe("/notifications");
  });

  it("opens the list when there is no address, or it leaves the site", () => {
    expect(notificationDestination(null)).toBe("/notifications");
    expect(notificationDestination("")).toBe("/notifications");
    expect(notificationDestination("https://example.com/x")).toBe("/notifications");
    expect(notificationDestination("//example.com/x")).toBe("/notifications");
  });

  it("does not mistake a car whose address starts with the word for a post page", () => {
    expect(notificationDestination("/cars/activity")).toBe("/cars/activity");
    expect(notificationDestination("/postscript")).toBe("/postscript");
  });
});
