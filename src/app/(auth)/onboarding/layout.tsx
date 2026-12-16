import type { ReactNode } from "react";

import { AuthFrame, Button, PageFrame, Wordmark } from "@/components/ui";
import { getViewer } from "@/lib/supabase/page-context";

import { logout } from "../actions";

/**
 * Onboarding (7.2): the same frame as the sign-in pages, under its own short
 * row: the wordmark, and the way out (N40). Onboarding has no Close, and
 * every other page sends an account without a handle back here, so an
 * account that can't finish (wrong Google account) could only loop:
 * signing out always works and lands on sign in. The wordmark goes nowhere
 * for the same reason.
 */
export default async function OnboardingLayout({ children }: { children: ReactNode }) {
  const viewer = await getViewer();
  return (
    <AuthFrame
      bar={
        <PageFrame className="authbar">
          <Wordmark />
          {viewer && (
            <form action={logout} className="authbar__out">
              <span className="authbar__who">
                {/* The space is kept for reading aloud; the margin draws it. */}
                Not{" "}
                <span className="authbar__email" title={viewer.email ?? undefined}>
                  {viewer.email ?? "you"}
                </span>
                ?
              </span>
              <Button type="submit" variant="quiet">
                Sign out
              </Button>
            </form>
          )}
        </PageFrame>
      }
    >
      {children}
    </AuthFrame>
  );
}
