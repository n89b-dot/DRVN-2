import "server-only";

import { readFulfillmentProfile } from "@/features/commerce/fulfillment";
import type { DeletionStatus } from "@/lib/account-deletion-status";
import { agentTabOpen } from "@/lib/agent/beta";
import { loadAgentMode } from "@/lib/agent/member-mode";
import { googleSignInEnabled } from "@/lib/auth-providers";
import type { SellerFulfillmentProfile } from "@/lib/database.types";
import { getConnectAccountId, getConnectStatus } from "@/lib/payments/connect";
import { listSavedCards, type SavedCard } from "@/lib/payments/customers";
import { payoutSetupState, type PayoutSetupState } from "@/lib/payments/payout-readiness";
import { getPaymentProvider } from "@/lib/payments/provider";
import { authenticatedRecently, signsInWithPassword } from "@/lib/reauthentication";
import type { getPageClient } from "@/lib/supabase/page-context";

import { loadAnalyticsConsent } from "./analytics-consent";
import type { IdentityProof } from "./reconfirm-identity";

/** A read that can fail. A failed one is said on its row and its pane, never
 *  drawn as an empty form that would save blanks over what is stored. */
export type Read<T> = { ok: true; value: T } | { ok: false };

const ok = <T,>(value: T): Read<T> => ({ ok: true, value });
const failed = { ok: false } as const;

type ProfileLink = { label: string; url: string };

export type SettingsProfile = {
  /** The member's id: their photo uploads go into a folder of that name. */
  id: string;
  email: string;
  username: string;
  display_name: string;
  headline: string;
  location: string;
  country: string | null;
  store_note: string | null;
  avatar_url: string | null;
  links: ProfileLink[];
  profile_type: string | null;
  /** The loaded profile's updated_at: a save is refused over any other. */
  revision: string;
};

/** Where payouts stand, from the same stored Stripe state /payouts reads. */
export type PayoutsSummary =
  | { kind: "test" }
  | { kind: "unavailable" }
  | { kind: "state"; state: PayoutSetupState };

export type ShopSummary = { isShop: boolean; verified: boolean; returnsAccepted: boolean; returnWindowDays: number };

export type SettingsData = {
  profile: SettingsProfile;
  proof: IdentityProof;
  payouts: PayoutsSummary;
  offerFloor: Read<number | null>;
  shop: Read<ShopSummary>;
  cards: Read<SavedCard[]>;
  fulfillment: Read<SellerFulfillmentProfile | null>;
  notificationPrefs: Read<unknown>;
  analyticsEnabled: boolean;
  blocked: Read<{ id: string; name: string }[]>;
  /** How many stored agent chat messages; the row shows while there are any, or while this can't be read. */
  agentChatMessages: Read<number>;
  agent: { mode: Awaited<ReturnType<typeof loadAgentMode>>; running: number } | null;
  /** Where an earlier deletion request stands; failed, the delete pane says it couldn't check and still works. */
  deletionStatus: Read<DeletionStatus>;
};

type Client = Awaited<ReturnType<typeof getPageClient>>;

async function readPayouts(userId: string): Promise<PayoutsSummary> {
  if (getPaymentProvider().name !== "stripe") return { kind: "test" };
  try {
    // The pointer read throws on a failed read (R2-05); the stored state
    // is read beside it. "Unavailable" is never "not set up": that would
    // offer to make a second payout account.
    const [, status] = await Promise.all([getConnectAccountId(userId), getConnectStatus(userId)]);
    return { kind: "state", state: payoutSetupState(status) };
  } catch {
    return { kind: "unavailable" };
  }
}

async function readBlocked(supabase: Client, userId: string): Promise<Read<{ id: string; name: string }[]>> {
  // N54: who this member has blocked (their own rows only), with names.
  const { data: rows, error } = await supabase.from("member_blocks").select("blocked_id").eq("blocker_id", userId).limit(200);
  if (error) return failed;
  const ids = (rows ?? []).map((b) => b.blocked_id);
  if (!ids.length) return ok([]);
  const { data: people, error: peopleError } = await supabase.from("profiles").select("id, username, display_name").in("id", ids);
  if (peopleError) return failed;
  const names = new Map((people ?? []).map((p) => [p.id, p.display_name ?? (p.username ? `@${p.username}` : "Member")]));
  return ok(ids.map((id) => ({ id, name: names.get(id) ?? "Member" })));
}

/**
 * Everything Settings says, in one parallel round: each row of the list
 * says what it is set to now, so the list needs nearly every read whichever
 * pane is open.
 */
export async function loadSettings(supabase: Client, user: { id: string; email?: string | null }): Promise<SettingsData> {
  const [
    { data: profile },
    payouts,
    floor,
    shopRead,
    cards,
    fulfillment,
    analyticsEnabled,
    agentOpen,
    chatRead,
    claims,
    google,
    deletionRead,
    prefs,
    blocked,
  ] = await Promise.all([
    supabase
      .from("profiles")
      .select("username, display_name, headline, location, country, store_note, avatar_url, links, profile_type, updated_at")
      .eq("id", user.id)
      .single(),
    readPayouts(user.id),
    // P-9: the floor has no client select grant (a buyer who could read it
    // would bid exactly it), so the owner asks a function that answers only
    // about themselves.
    supabase.rpc("my_default_offer_floor"),
    supabase
      .from("shop_profiles")
      .select("verification_status, returns_accepted, return_window_days")
      .eq("profile_id", user.id)
      .maybeSingle(),
    listSavedCards(user.id).then(ok, () => failed),
    readFulfillmentProfile(user.id).then((r) => (r.ok ? ok(r.profile) : failed)),
    loadAnalyticsConsent(supabase, user.id),
    agentTabOpen(),
    // N125: the stored agent chat, read as the member, for Privacy.
    supabase.from("agent_messages").select("id", { count: "exact", head: true }).eq("owner_id", user.id),
    // N41/N45: how this member confirms it's them, from the session's claims.
    supabase.auth.getClaims().then(({ data }) => data?.claims ?? null, () => null),
    googleSignInEnabled(),
    // N35: where an earlier deletion request stands, the member's own only.
    supabase.rpc("my_account_deletion_status"),
    // N62: the caller's own notification settings, from a function that
    // answers only for them.
    supabase.rpc("my_notification_prefs"),
    readBlocked(supabase, user.id),
  ]);
  // Never draw the profile form over a row that failed to load: its fields
  // would seed as empty strings and Save would blank the profile.
  if (!profile) throw new Error("Settings could not load your profile.");

  // AG-7: the agent's mode and how many mandates are live, only while the
  // agent is open to members at all.
  const agent = agentOpen
    ? await Promise.all([
        loadAgentMode(user.id),
        supabase.from("agent_mandates").select("id", { count: "exact", head: true }).eq("owner_id", user.id).in("status", ["active", "paused"]),
      ]).then(([mode, { count }]) => ({ mode, running: count ?? 0 }))
    : null;

  return {
    profile: {
      id: user.id,
      email: user.email ?? "",
      username: profile.username ?? "",
      display_name: profile.display_name ?? "",
      headline: profile.headline ?? "",
      location: profile.location ?? "",
      country: profile.country ?? null,
      store_note: profile.store_note ?? null,
      avatar_url: profile.avatar_url ?? null,
      links: (Array.isArray(profile.links) ? profile.links : []) as ProfileLink[],
      profile_type: profile.profile_type ?? null,
      revision: profile.updated_at,
    },
    proof: {
      usesPassword: signsInWithPassword(claims?.app_metadata),
      google,
      confirmedRecently: authenticatedRecently(claims),
    },
    payouts,
    offerFloor: floor.error ? failed : ok((floor.data as number | null) ?? null),
    shop: shopRead.error
      ? failed
      : ok({
          isShop: profile.profile_type === "shop",
          verified: shopRead.data?.verification_status === "verified",
          returnsAccepted: shopRead.data?.returns_accepted ?? false,
          returnWindowDays: shopRead.data?.return_window_days ?? 30,
        }),
    cards,
    fulfillment,
    notificationPrefs: prefs.error ? failed : ok(prefs.data ?? {}),
    analyticsEnabled,
    blocked,
    agentChatMessages: chatRead.error ? failed : ok(chatRead.count ?? 0),
    agent,
    deletionStatus: deletionRead.error ? failed : ok((deletionRead.data as unknown as DeletionStatus) ?? null),
  };
}
