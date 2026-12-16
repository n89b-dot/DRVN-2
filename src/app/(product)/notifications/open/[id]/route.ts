import { NextResponse } from "next/server";

import { notificationDestination } from "@/lib/notifications/destination";

import { markNotificationRead } from "../../actions";

/**
 * The click-through for a notification row: mark it read, then send the
 * reader on to wherever it actually points, or to the list when that page is
 * gone. Kept as a route handler (rather than a `<form>` wrapping each row) so
 * the row stays a normal link.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  const result = await markNotificationRead(id);
  if ("error" in result) {
    // A failed write names the notice, so the page can offer to open it again.
    const destination =
      result.error === "write_failed" ? `/notifications?notice=read_failed&id=${encodeURIComponent(id)}` : "/notifications";
    return away(destination);
  }

  return away(notificationDestination(result.href));
}

// A relative Location, as sign-out sends: the server's own idea of its
// origin (localhost) can differ from the host the reader is on (127.0.0.1,
// a proxy's), and a redirect to another host drops their session cookie.
function away(path: string) {
  return new NextResponse(null, { status: 303, headers: { Location: path, "Cache-Control": "no-store" } });
}
