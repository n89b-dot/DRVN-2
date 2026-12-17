import "server-only";

import { cookies } from "next/headers";

import { validTimeZone, VIEWER_TZ_COOKIE } from "./viewer-timezone";

/**
 * The reader's zone as their browser last reported it (the member frame
 * writes it: src/app/(product)/reader-time-zone.tsx), or null before it has.
 * A page passes it to dayIn and dayTimeIn, which say UTC when it is null.
 */
export async function readerTimeZone(): Promise<string | null> {
  return validTimeZone((await cookies()).get(VIEWER_TZ_COOKIE)?.value);
}
