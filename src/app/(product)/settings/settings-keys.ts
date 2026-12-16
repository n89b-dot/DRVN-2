/** What can be open in Settings, each at /settings/{key}. Payouts opens
 *  /payouts, where the payout account lives; Handle opens nothing. */
export const SETTING_KEYS = [
  "account",
  "profile",
  "shipping",
  "offers",
  "shop",
  "agent",
  "cards",
  "notifications",
  "analytics",
  "blocked",
  "agent-chat",
  "data",
  "delete",
  "signout",
] as const;
export type SettingKey = (typeof SETTING_KEYS)[number];

export const SETTING_TITLES: Record<SettingKey, string> = {
  account: "Sign-in",
  profile: "Your profile",
  shipping: "Shipping from",
  offers: "Lowest offer, by default",
  shop: "Selling as",
  agent: "Your agent",
  cards: "Saved cards",
  notifications: "Notifications",
  analytics: "Product analytics",
  blocked: "Blocked members",
  "agent-chat": "Your chat with your agent",
  data: "Download your data",
  delete: "Delete your account",
  signout: "Sign out",
};

/** Hashes from the page before 7.2, and the old section names: old links
 *  and bookmarks still open the right thing. */
export const OLD_HASHES: Record<string, string> = {
  account: "/settings/account",
  profile: "/settings/profile",
  keeper: "/settings/profile",
  notifications: "/settings/notifications",
  signals: "/settings/notifications",
  privacy: "/settings/analytics",
  agent: "/settings/agent",
  "agent-chat": "/settings/agent-chat",
  payments: "/settings/cards",
  payouts: "/payouts",
  shipping: "/settings/shipping",
  shop: "/settings/shop",
  danger: "/settings/delete",
};

export function isSettingKey(value: string): value is SettingKey {
  return (SETTING_KEYS as readonly string[]).includes(value);
}
