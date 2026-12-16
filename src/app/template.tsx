import type { ReactNode } from "react";

import { PageFade } from "@/components/ui";

/** Changing page is a short cross-fade (DESIGN.md, "Movement"). This one
 * covers a change between page groups; each group's own covers its pages. */
export default function Template({ children }: { children: ReactNode }) {
  return <PageFade>{children}</PageFade>;
}
