import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { payoutsSaid, settingValues } = await import("./settings-list");
import type { SettingsData } from "./settings-data";

const base: SettingsData = {
  profile: {
    id: "member-1",
    email: "member@example.com",
    username: "apexdriver",
    display_name: "Apex Driver",
    headline: "",
    location: "Oakland, CA",
    country: "US",
    store_note: null,
    avatar_url: null,
    links: [],
    profile_type: "member",
    revision: "2026-12-17T10:00:00+00:00",
  },
  proof: { usesPassword: true, google: false, confirmedRecently: false },
  payouts: { kind: "state", state: "enabled" },
  offerFloor: { ok: true, value: 80 },
  shop: { ok: true, value: { isShop: false, verified: false, returnsAccepted: false, returnWindowDays: 30 } },
  cards: { ok: true, value: [{ id: "pm_1", kind: "card", brand: "visa", last4: "4242", expMonth: 1, expYear: 30, email: null }] },
  fulfillment: { ok: true, value: null },
  notificationPrefs: { ok: true, value: { listing_saves: false, car_engagement: false } },
  analyticsEnabled: false,
  blocked: { ok: true, value: [{ id: "b", name: "Someone" }] },
  agentChatMessages: { ok: true, value: 0 },
  agent: null,
  deletionStatus: { ok: true, value: null },
};

describe("Settings' rows say what each is set to now (7.2)", () => {
  it("in the drawn words", () => {
    const v = settingValues(base);
    expect(v.account).toBe("member@example.com · password set");
    expect(v.handle).toBe("@apexdriver — can't be changed");
    expect(v.profile).toBe("Apex Driver · Oakland, CA");
    expect(v.payouts).toBe("On");
    expect(v.offers).toBe("80% of the asking price");
    expect(v.shop).toBe("A person, not a shop");
    expect(v.cards).toBe("Visa •••• 4242");
    expect(v.notifications).toBe("On, except saves and likes");
    expect(v.analytics).toBe("Off in this browser");
    expect(v.blocked).toBe("1 member");
    expect(v.shipping).toBe("Not set");
    expect(v.signout).toBe("Signed in as member@example.com");
  });

  it("says a failed read failed, never a value it doesn't have", () => {
    const v = settingValues({ ...base, offerFloor: { ok: false }, cards: { ok: false }, fulfillment: { ok: false }, notificationPrefs: { ok: false }, blocked: { ok: false } });
    for (const key of ["offers", "cards", "shipping", "notifications", "blocked"] as const) expect(v[key]).toBe("Couldn't load it just now");
  });

  it("keeps the agent chat row when its count couldn't be read, and says the delete pane couldn't check", () => {
    const v = settingValues({ ...base, agentChatMessages: { ok: false }, deletionStatus: { ok: false } });
    expect(v["agent-chat"]).toBe("Couldn't load it just now");
    expect(v.delete).toBe("Couldn't check for an earlier request");
  });

  it("says Test mode once, on the Payouts row", () => {
    expect(payoutsSaid({ kind: "test" })).toBe("Test mode: no money moves");
    expect(payoutsSaid({ kind: "unavailable" })).toBe("Couldn't check just now");
    expect(payoutsSaid({ kind: "state", state: "verifying" })).toBe("Stripe is checking your details");
  });
});
