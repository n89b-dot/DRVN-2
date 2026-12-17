import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { getPageClient, getViewer } from "@/lib/supabase/page-context";

import { loadSettings } from "./settings-data";
import { SettingsView } from "./settings-view";

export const metadata = { title: "Settings - DRVN" };

/**
 * Settings (7.2): on a phone the list of short groups; at desktop widths the
 * list with Sign-in open beside it. Each thing opens at /settings/{key}.
 */
export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ changed?: string }>;
}) {
  const supabase = await getPageClient();
  const user = await getViewer();
  if (!user) redirect("/login");
  const { changed } = await searchParams;
  const [data, notice] = await Promise.all([
    loadSettings(supabase, user),
    // Landing from an email-change link (/confirm, readiness 53). Both
    // addresses must confirm, so the notice says whether the change is
    // done or still waiting on the other link.
    changed === "email" ? emailChangeNotice(supabase) : null,
  ]);
  const night = (await cookies()).get("ls-theme")?.value === "night";
  return <SettingsView data={data} open="account" show="list" notice={notice} night={night} />;
}

async function emailChangeNotice(
  supabase: Awaited<ReturnType<typeof getPageClient>>,
): Promise<{ done: boolean; title: string; body: string } | null> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;
  if (user.new_email) {
    return {
      done: false,
      title: "One link confirmed",
      body: `The change to ${user.new_email} completes once the link sent to the other address has been opened too.`,
    };
  }
  return {
    done: true,
    title: "Sign-in email updated",
    body: `You now sign in with ${user.email ?? "your new address"}.`,
  };
}
