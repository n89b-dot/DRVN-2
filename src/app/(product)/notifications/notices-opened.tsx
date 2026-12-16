"use client";

import { useEffect } from "react";

import { VIEWER_TZ_COOKIE } from "@/lib/viewer-timezone";

import { markUnlinkedNoticesRead } from "./actions";

/**
 * Runs once the list is really open in a browser (a prefetch mounts
 * nothing): marks the unread notices on it that have no link as read, and
 * tells the server the reader's timezone, so Today and Yesterday are the
 * reader's days on the next visit. Draws nothing.
 */
export function NoticesOpened({ unlinkedUnread, timeZone }: { unlinkedUnread: string[]; timeZone: string }) {
  const key = unlinkedUnread.join(",");
  useEffect(() => {
    const ids = key ? key.split(",") : [];
    if (ids.length) void markUnlinkedNoticesRead(ids).catch(() => undefined);
  }, [key]);
  useEffect(() => {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (zone && zone !== timeZone) document.cookie = `${VIEWER_TZ_COOKIE}=${encodeURIComponent(zone)}; path=/; max-age=31536000; samesite=lax`;
  }, [timeZone]);
  return null;
}
