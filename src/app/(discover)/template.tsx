import type { ReactNode } from "react";

import { PageFade } from "@/components/ui";

/** Changing page is a short cross-fade (DESIGN.md, "Movement"). */
export default function Template({ children }: { children: ReactNode }) {
  return <PageFade>{children}</PageFade>;
}
