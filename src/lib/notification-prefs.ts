/**
 * Notification preference keys — all default to enabled when unset. In the
 * order and the two groups Settings shows them (7.2): what happens around
 * buying and selling first, then what people do. Each has a short name for
 * the Notifications row's summary ("On, except saves and likes").
 *
 * Widened alongside migration 0009: the old list covered four events, so the
 * majority of what the product now raises — questions, reviews,
 * dispatch updates — had no toggle, and `offers_sales` rendered a
 * checkbox that governed nothing.
 */
export const NOTIFICATION_PREFS = [
  {
    key: "offers_sales",
    group: "Buying and selling",
    label: "Offers and sales",
    short: "offers and sales",
    hint: "New offers, counters, accepted offers and sold parts",
  },
  {
    key: "questions",
    group: "Buying and selling",
    label: "Questions",
    short: "questions",
    hint: "A buyer asks about one of your parts",
  },
  {
    key: "order_updates",
    group: "Buying and selling",
    label: "Dispatch and delivery",
    short: "dispatch and delivery",
    hint: "Dispatch, delivery and problems on your orders, in the app and by email. Receipts, refunds and payout notices always come.",
  },
  {
    key: "saved_searches",
    group: "Buying and selling",
    label: "Saved-search matches",
    short: "saved-search matches",
    hint: "New parts matching a search you switched on",
  },
  {
    // The email channel for the same matches (N78): one digest a day per
    // search at most. Governs no in-app kind; turning off the preference
    // above stops these emails too.
    key: "saved_search_emails",
    group: "Buying and selling",
    label: "Saved-search emails",
    short: "saved-search emails",
    hint: "One email a day at most for each search",
  },
  {
    // PRD 2026-12 B-2. In the app only. The database reads this key when it
    // writes the notice (deliver_followed_seller_notices, 20261208150000),
    // so the name is fixed there too.
    key: "followed_sellers",
    group: "Buying and selling",
    label: "New parts from sellers you follow",
    short: "sellers you follow",
    hint: "One notice per seller, however many they list",
  },
  {
    key: "profile_follows",
    group: "People",
    label: "New followers",
    short: "new followers",
    hint: "Someone follows you",
  },
  {
    key: "listing_saves",
    group: "People",
    label: "Saves and likes on your parts",
    short: "saves and likes",
    hint: "Someone saves or likes one of your parts",
  },
  {
    key: "car_engagement",
    group: "People",
    label: "Saves and likes on your cars",
    short: "saves and likes",
    hint: "Someone saves or likes one of your cars",
  },
  {
    key: "reviews",
    group: "People",
    label: "Reviews",
    short: "reviews",
    hint: "Someone rates you after a sale",
  },
] as const;

export const NOTIFICATION_PREF_GROUPS = ["Buying and selling", "People"] as const;

export type NotificationPrefKey = (typeof NOTIFICATION_PREFS)[number]["key"];
export type NotificationPrefs = Partial<Record<NotificationPrefKey, boolean>>;

const KEYS = new Set<string>(NOTIFICATION_PREFS.map((p) => p.key));

export function prefEnabled(prefs: unknown, key: NotificationPrefKey): boolean {
  if (!prefs || typeof prefs !== "object") return true;
  const value = (prefs as Record<string, unknown>)[key];
  return value !== false;
}

/**
 * Maps a notification `kind` (set by the DB triggers) onto the preference that
 * governs it. Unknown kinds are always shown — a new event type should surface
 * rather than silently vanish because nobody added a toggle for it.
 */
export function prefKeyForKind(kind: string): NotificationPrefKey | null {
  const key = (() => {
    if (kind === "follow") return "profile_follows";
    // A saved part is governed by the marketplace preference; a saved car or
    // profile by the engagement one.
    if (kind === "listing_save" || kind === "listing_like") return "listing_saves";
    if (kind === "save" || kind === "like") return "car_engagement";
    if (kind === "review") return "reviews";
    if (kind === "question") return "questions";
    if (kind.startsWith("offer")) return "offers_sales";
    if (kind === "order_sold" || kind === "order_paid") return "offers_sales";
    if (kind.startsWith("order")) return "order_updates";
    if (kind.startsWith("dispute")) return "order_updates";
    if (kind === "saved_search") return "saved_searches";
    if (kind === "followed_seller_listing") return "followed_sellers";
    return null;
  })();

  return key && KEYS.has(key) ? (key as NotificationPrefKey) : null;
}

/** Whether a notification of this kind is shown under these preferences —
 *  the one rule for the list, the bell badge and the "N unread" line. */
export function kindIsShown(prefs: unknown, kind: string): boolean {
  const key = prefKeyForKind(kind);
  return key ? prefEnabled(prefs, key) : true;
}

/** The kinds each preference governs, as `prefKeyForKind` decides them —
 *  exact kinds plus kind prefixes, minus exact kinds a prefix must not take. */
const PREF_KIND_RULES: Record<NotificationPrefKey, { kinds?: string[]; prefixes?: string[]; except?: string[] }> = {
  profile_follows: { kinds: ["follow"] },
  car_engagement: { kinds: ["save", "like"] },
  reviews: { kinds: ["review"] },
  listing_saves: { kinds: ["listing_save", "listing_like"] },
  questions: { kinds: ["question"] },
  offers_sales: { kinds: ["order_sold", "order_paid"], prefixes: ["offer"] },
  // `order…` is dispatch and delivery except the two sale kinds above.
  order_updates: { prefixes: ["order", "dispute"], except: ["order_sold", "order_paid"] },
  saved_searches: { kinds: ["saved_search"] },
  saved_search_emails: {},
  followed_sellers: { kinds: ["followed_seller_listing"] },
};

/**
 * `kindIsShown` as one PostgREST `or` filter, so muted kinds are left out by
 * the query itself and a page of results is a full page. Null when nothing
 * is muted. Pass it to `.or()`: the single `and(...)` term inside means
 * every condition holds.
 */
export function mutedKindFilter(prefs: unknown): string | null {
  const muted = NOTIFICATION_PREFS.map((p) => p.key).filter((key) => !prefEnabled(prefs, key));
  const exact = new Set<string>();
  const terms: string[] = [];
  for (const key of muted) {
    const rule = PREF_KIND_RULES[key];
    for (const kind of rule.kinds ?? []) exact.add(kind);
    for (const prefix of rule.prefixes ?? []) {
      // A prefix's exceptions stay visible unless they are muted themselves.
      const keep = (rule.except ?? []).filter((kind) => kindIsShown(prefs, kind));
      terms.push(
        keep.length
          ? `or(kind.not.like.${prefix}*,kind.in.(${keep.join(",")}))`
          : `kind.not.like.${prefix}*`
      );
    }
  }
  if (exact.size) terms.unshift(`kind.not.in.(${[...exact].join(",")})`);
  return terms.length ? `and(${terms.join(",")})` : null;
}

/**
 * What the Notifications row in Settings says: "All on", "All off", "On,
 * except saves and likes" or "Off, except questions". Names that mean the
 * same to a reader (the two "saves and likes") are said once; past three
 * names it says "Some on, some off" rather than a list.
 */
export function prefsSummary(prefs: unknown): string {
  const on = NOTIFICATION_PREFS.filter((p) => prefEnabled(prefs, p.key));
  const off = NOTIFICATION_PREFS.filter((p) => !prefEnabled(prefs, p.key));
  if (!off.length) return "All on";
  if (!on.length) return "All off";
  const said = (list: readonly { short: string }[]) => [...new Set(list.map((p) => p.short))];
  const [lead, names] = off.length <= on.length ? ["On, except", said(off)] : ["Off, except", said(on)];
  if (names.length > 3) return "Some on, some off";
  const words = names.length === 1 ? names[0] : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
  return `${lead} ${words}`;
}

/** Every preference as stored: true or false for each key, the shape
 *  Settings saves whole after each switch. */
export function prefsWhole(prefs: unknown): Record<NotificationPrefKey, boolean> {
  return Object.fromEntries(NOTIFICATION_PREFS.map((p) => [p.key, prefEnabled(prefs, p.key)])) as Record<NotificationPrefKey, boolean>;
}
