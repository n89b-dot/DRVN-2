import { NextResponse } from "next/server";

import { notificationDestination } from "@/lib/notifications/destination";

import { markNotificationRead } from "../../actions";

/**
 * The click-through for a notification row: mark it read, then send the
 * reader on to wherever it actually points, or to the list when that page is
 * gone. Kept as a route handler (rather than a `<form>` wrapping each row) so
 * the row stays a normal link.
 */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { origin } = new URL(request.url);

  const result = await markNotificationRead(id);
  if ("error" in result) {
    // A failed write names the notice, so the page can offer to open it again.
    const destination =
      result.error === "write_failed" ? `/notifications?notice=read_failed&id=${encodeURIComponent(id)}` : "/notifications";
    return NextResponse.redirect(`${origin}${destination}`);
  }

  return NextResponse.redirect(`${origin}${notificationDestination(result.href)}`);
}
