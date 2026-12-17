import { ImageResponse } from "next/og";

import { shareImageOptions } from "@/lib/fonts/og";
import { DrvnShare, SHARE_SIZE } from "@/lib/share-card/cards";

export const alt = "DRVN, the parts marketplace for modified cars";
export const size = SHARE_SIZE;
export const contentType = "image/png";

/**
 * DRVN's share image (Tuner 7.3e), for `/` and every page without its own:
 * the Panel, "The parts marketplace for modified cars." and the needle. It
 * reads nothing, so it is the same for everyone and may be kept.
 */
export default async function DrvnCard() {
  return new ImageResponse(<DrvnShare />, await shareImageOptions(size));
}
