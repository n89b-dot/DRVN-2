import { cookies } from "next/headers";

import { LivesheetBar } from "@/components/ui";

/** The front door's own signed-out bar, over the sign-in pages (7.2). */
export async function DoorBar() {
  const night = (await cookies()).get("ls-theme")?.value === "night";
  return <LivesheetBar signedIn={false} initialNight={night} />;
}
