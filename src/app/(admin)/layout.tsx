import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";

import { getAdminContext } from "@/lib/admin/guard";
import { getAdminIdentity, getNavCounts } from "@/lib/admin/queries";

import { SlashFocus } from "@/components/ui/slash-focus";
import { ConsoleFrame } from "./admin/_components/console-frame";
import { AdminActionToast } from "./admin/_components/admin-action-toast";
import { Note, PageFrame } from "@/components/ui";

/**
 * Metadata must not leak the console's existence: a static `title` here would
 * stamp "Console - DRVN" on the 404 a non-admin sees, confirming the route.
 * Resolve it conditionally — non-admins get nothing, so the not-found page
 * keeps its own metadata. getAdminContext is request-cached, so this and the
 * layout gate share one lookup.
 */
export async function generateMetadata() {
  const ctx = await getAdminContext();
  if (!ctx) return {};
  return { title: "Console - DRVN", robots: { index: false, follow: false } };
}

/**
 * The admin gate. Non-admins — signed out, signed in, whoever — get a real
 * 404: the same not-found page any unknown route renders, so the console's
 * existence is not confirmed by a 403. The layout check is convenience: it
 * doesn't re-run on client navigation and a hand-made request can skip it, so
 * every privileged read checks again beside the data (requireAdminRead in
 * src/lib/admin/guard.ts, N11) and every server action re-verifies membership
 * itself (src/lib/admin/actions.ts).
 *
 * Not the product AppShell: the console draws the member app's side menu and
 * pill row with its own sections (ConsoleFrame), structured so the whole
 * (admin) group could lift onto a separate origin behind Cloudflare Access
 * without touching the product app.
 */
export default async function AdminLayout({ children }: { children: ReactNode }) {
  const ctx = await getAdminContext();
  if (!ctx) notFound();

  const [counts, identity, jar, userRes] = await Promise.all([
    getNavCounts(),
    getAdminIdentity(ctx.userId),
    cookies(),
    ctx.supabase.auth.getUser(),
  ]);
  // Same cookie the product shell reads, so the toggle renders the right icon
  // server-side — no flash of the wrong palette on hydration.
  const night = jar.get("ls-theme")?.value === "night";
  const identityLabel =
    identity.displayName ?? (identity.username ? `@${identity.username}` : (userRes.data.user?.email ?? "Signed in"));

  return (
    <ConsoleFrame
      counts={counts}
      who={identityLabel}
      role={ctx.role === "viewer" ? "viewer" : "admin"}
      email={userRes.data.user?.email ?? undefined}
      initialNight={night}
    >
      <PageFrame as="main" className="console-main py-8">
        {/* `/` jumps to the page's search — the console is a power-user surface. */}
        <SlashFocus />
        {/* Said once, at the top of every page: the controls are not drawn. */}
        {ctx.role === "viewer" && (
          <Note className="mb-4">This is a view-only account: you can look at everything here, and change nothing.</Note>
        )}
        {children}
      </PageFrame>
      <AdminActionToast />
    </ConsoleFrame>
  );
}
