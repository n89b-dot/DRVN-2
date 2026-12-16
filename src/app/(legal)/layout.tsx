import { cookies } from "next/headers";
import Link from "next/link";
import type { ReactNode } from "react";

import { AppShell, Foot, PageFrame } from "@/components/ui";
import { AgentPanel } from "@/features/agent/agent-panel";
import { agentStepOpen, agentTabOpen } from "@/lib/agent/beta";
import { loadShellCounts, loadShellMember } from "@/lib/shell-counts";
import { cartCount as getCartCount } from "@/lib/cart";
import { getPageClient, getViewer } from "@/lib/supabase/page-context";

/**
 * Policy pages. Reachable signed in or out, in the same frame as every other
 * page: a member gets the side menu and the bottom bar (terms and privacy
 * used to drop them into the visitor's bar, so Settings → Privacy policy
 * lost the way back), a visitor the public header and the phone's bar. Resolving the session opts these pages out of static prerendering (a
 * cookies() + auth read runs on every request), the deliberate trade for a
 * header that doesn't lie about whether you're signed in.
 */
export default async function LegalLayout({ children }: { children: ReactNode }) {
  const [supabase, user, cartCount, jar] = await Promise.all([getPageClient(), getViewer(), getCartCount(), cookies()]);
  // The member's name and photo come with the counts, after the frame shows.
  const counts = Promise.all([
    loadShellCounts(supabase, user?.id ?? null),
    loadShellMember(supabase, user?.id ?? null),
  ]).then(([values, me]) => ({ ...values, me }));

  const page = (
    <PageFrame width="narrow" className="pb-10">
      {children}
      <Foot
        left="DRVN"
        right={
          <span className="flex flex-wrap gap-4">
            <Link href="/terms">Terms</Link>
            <Link href="/privacy">Privacy</Link>
            <Link href="/fees">Fees</Link>
            <Link href="/protection">Protection</Link>
            <Link href="/copyright">Copyright</Link>
          </span>
        }
      />
    </PageFrame>
  );

  // One frame signed in or out, as on the Marketplace: a visitor gets the
  // public header and the phone's bar of icons (N-7) too.
  const agentPanel = Boolean(user) && (await agentTabOpen()) && (await agentStepOpen("chat"));
  return (
      <AppShell
        signedIn={Boolean(user)}
        initialNight={jar.get("ls-theme")?.value === "night"}
        initialRailOpen={jar.get("ls-rail")?.value !== "closed"}
        initialMktOpen={jar.get("ls-mkt")?.value !== "closed"}
        cartCount={cartCount}
        counts={counts}
        aside={agentPanel ? <AgentPanel /> : null}
        initialPanel={jar.get("ls-panel")?.value ?? null}
      >
        {page}
      </AppShell>
  );
}
