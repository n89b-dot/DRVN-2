import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";

import { getPageClient, getViewer } from "@/lib/supabase/page-context";

import { loadSettings } from "../settings-data";
import { SETTING_TITLES, isSettingKey } from "../settings-keys";
import { SettingsView } from "../settings-view";

export async function generateMetadata({ params }: { params: Promise<{ setting: string }> }) {
  const { setting } = await params;
  return { title: isSettingKey(setting) ? `${SETTING_TITLES[setting]} · Settings - DRVN` : "Settings - DRVN" };
}

/** One thing in Settings, open beside the list (on a phone, on its own with
 *  "← Settings"). */
export default async function SettingPage({ params }: { params: Promise<{ setting: string }> }) {
  const { setting } = await params;
  if (!isSettingKey(setting)) notFound();
  const supabase = await getPageClient();
  const user = await getViewer();
  if (!user) redirect(`/login?next=${encodeURIComponent(`/settings/${setting}`)}`);
  const data = await loadSettings(supabase, user);
  // Shown only while they apply: the agent while it is open to members,
  // its chat while there is one. A chat that couldn't be read stays, to
  // say so.
  const noChat = data.agentChatMessages.ok && data.agentChatMessages.value === 0;
  if ((setting === "agent" && !data.agent) || (setting === "agent-chat" && noChat)) redirect("/settings");
  const night = (await cookies()).get("ls-theme")?.value === "night";
  return <SettingsView data={data} open={setting} show="detail" night={night} />;
}
