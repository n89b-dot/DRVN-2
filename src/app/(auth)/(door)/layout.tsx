import { Suspense, type ReactNode } from "react";

import { AuthFrame } from "@/components/ui";

import { DoorBar } from "../door-bar";
import { ForSaleNow } from "../for-sale-now";

/**
 * Sign in, sign up and the password reset (7.2): under the front door's
 * own bar, the form beside "For sale now" from 1024px. The parts stream in
 * after the form, so they never hold it up.
 */
export default function DoorLayout({ children }: { children: ReactNode }) {
  return (
    <AuthFrame
      bar={<DoorBar />}
      asideLabel="For sale now"
      aside={
        <Suspense fallback={null}>
          <ForSaleNow />
        </Suspense>
      }
    >
      {children}
    </AuthFrame>
  );
}
