import type { ReactNode } from "react";

import { AuthFrame } from "@/components/ui";

import { DoorBar } from "../door-bar";

/**
 * The emailed links' pages and the admin step-up (7.2): one block under the
 * front door's bar, with nothing beside it.
 */
export default function GateLayout({ children }: { children: ReactNode }) {
  return <AuthFrame bar={<DoorBar />}>{children}</AuthFrame>;
}
