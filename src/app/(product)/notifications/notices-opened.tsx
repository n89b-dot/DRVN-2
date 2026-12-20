"use client";

import { useEffect } from "react";

import { markUnlinkedNoticesRead } from "./actions";

/**
 * Runs once the list is really open in a browser (a prefetch mounts
 * nothing): marks the unread notices on it that have no link as read. The
 * reader's zone, for Today and Yesterday, is written by the member frame
 * (src/lib/reader-time-zone.tsx). Draws nothing.
 */
export function NoticesOpened({ unlinkedUnread }: { unlinkedUnread: string[] }) {
  const key = unlinkedUnread.join(",");
  useEffect(() => {
    const ids = key ? key.split(",") : [];
    if (ids.length) void markUnlinkedNoticesRead(ids).catch(() => undefined);
  }, [key]);
  return null;
}
