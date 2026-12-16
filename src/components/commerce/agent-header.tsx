import type { ReactNode } from "react";

import { Badge, PageSub, Statement } from "@/components/ui";
import { cx } from "@/lib/format";

/**
 * The agent's head (Tuner): the statement "Your agent.", a Beta label until
 * auto-accept graduates, and one line saying what it is doing ("Handling
 * offers on 3 listings · 2 need you"). The page's h1.
 */
export function AgentHeader({ status, className }: { status: ReactNode; className?: string }) {
  return (
    <header className={cx("mb-6 grid gap-2 pt-4", className)}>
      <div className="flex flex-wrap items-center gap-3">
        <Statement size="l">
          Your <strong>agent.</strong>
        </Statement>
        <Badge>Beta</Badge>
      </div>
      <PageSub keep>{status}</PageSub>
    </header>
  );
}
