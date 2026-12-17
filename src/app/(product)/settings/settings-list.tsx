import { SettingGroup, SettingRow, ThemeSetting } from "@/components/ui";
import { deletionStatusNotice } from "@/lib/account-deletion-status";
import { prefsSummary } from "@/lib/notification-prefs";
import { savedCardName } from "@/lib/payments/card-brand";

import type { PayoutsSummary, Read, SettingsData } from "./settings-data";
import { SETTING_TITLES, type SettingKey } from "./settings-keys";

const COULD_NOT = "Couldn't load it just now";

function said<T>(read: Read<T>, say: (value: T) => string): string {
  return read.ok ? say(read.value) : COULD_NOT;
}

/** The Payouts row, in the words /payouts uses for the same state. */
export function payoutsSaid(payouts: PayoutsSummary): string {
  if (payouts.kind === "test") return "Test mode: no money moves";
  if (payouts.kind === "unavailable") return "Couldn't check just now";
  return { enabled: "On", verifying: "Stripe is checking your details", restricted: "Paused: finish setup", not_started: "Not set up" }[
    payouts.state
  ];
}

function plural(n: number, one: string, many: string) {
  return n === 1 ? `1 ${one}` : `${n} ${many}`;
}

/** What each row says it is set to now. Exported for its test. */
export function settingValues(data: SettingsData): Partial<Record<SettingKey | "handle" | "payouts", string>> {
  const { profile } = data;
  const agentWords = { off: "Off", suggest: "Suggests, never acts", act: "Acts within your rules" } as const;
  return {
    account: `${profile.email} · ${data.proof.usesPassword ? "password set" : "signs in with Google"}`,
    handle: profile.username ? `@${profile.username} — can't be changed` : "Not set",
    profile: [profile.display_name, profile.location].filter(Boolean).join(" · ") || "Not filled in",
    payouts: payoutsSaid(data.payouts),
    shipping: said(data.fulfillment, (f) => {
      if (!f) return "Not set";
      const place = [f.city, [f.state, f.postal_code].filter(Boolean).join(" ")].filter(Boolean).join(", ");
      return `${place} · ${plural(f.default_handling_days, "day", "days")} to dispatch`;
    }),
    offers: said(data.offerFloor, (pct) => (pct == null ? "None set" : `${pct}% of the asking price`)),
    shop: said(data.shop, (s) => (s.isShop ? (s.verified ? "A verified shop" : "A shop") : "A person, not a shop")),
    agent: data.agent ? agentWords[data.agent.mode] : undefined,
    cards: said(data.cards, (cards) => {
      if (!cards.length) return "None saved";
      const [first] = cards;
      const name = savedCardName(first);
      return cards.length > 1 ? `${name} and ${plural(cards.length - 1, "more", "more")}` : name;
    }),
    notifications: said(data.notificationPrefs, prefsSummary),
    analytics: data.analyticsEnabled ? "On in this browser" : "Off in this browser",
    blocked: said(data.blocked, (list) => (list.length ? plural(list.length, "member", "members") : "No one")),
    "agent-chat": said(data.agentChatMessages, () => "Kept until you clear it"),
    data: "A private package of your account",
    delete: data.deletionStatus.ok ? (deletionStatusNotice(data.deletionStatus.value)?.title ?? "") : "Couldn't check for an earlier request",
    signout: `Signed in as ${profile.email}`,
  };
}

/**
 * Settings as short groups, each row saying what it is set to now (7.2):
 * people come here rarely, so the list is read at a glance and a tap opens
 * the one thing. `open` marks the row open beside the list.
 */
export function SettingsList({ data, open, night = false }: { data: SettingsData; open: SettingKey | null; night?: boolean }) {
  const v = settingValues(data);
  const row = (key: SettingKey) => (
    <SettingRow key={key} title={SETTING_TITLES[key]} value={v[key]} href={`/settings/${key}`} current={open === key} />
  );
  return (
    <nav aria-label="Settings" className="grid gap-6">
      <SettingGroup label="Account">
        {row("account")}
        <SettingRow title="Handle" value={v.handle} />
      </SettingGroup>
      <SettingGroup label="Profile">{row("profile")}</SettingGroup>
      <SettingGroup label="Selling">
        <SettingRow title="Payouts" value={v.payouts} href="/payouts" />
        {row("shipping")}
        {row("offers")}
        {row("shop")}
        {data.agent ? row("agent") : null}
      </SettingGroup>
      <SettingGroup label="Buying">{row("cards")}</SettingGroup>
      <SettingGroup label="Notices">{row("notifications")}</SettingGroup>
      {/* The same switch as the bar's and the phone menu's, kept only in
          this browser's cookie. */}
      <SettingGroup label="Appearance">
        <SettingRow title="Theme" value="This browser" control={<ThemeSetting initialNight={night} />} />
      </SettingGroup>
      <SettingGroup label="Privacy">
        {row("analytics")}
        {row("blocked")}
        {!data.agentChatMessages.ok || data.agentChatMessages.value > 0 ? row("agent-chat") : null}
      </SettingGroup>
      <SettingGroup label="Your data">
        {row("data")}
        {row("delete")}
      </SettingGroup>
      <SettingGroup>{row("signout")}</SettingGroup>
    </nav>
  );
}
