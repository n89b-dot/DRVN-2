import { describe, expect, it } from "vitest";

import { NOTIFICATION_PREFS, kindIsShown, mutedKindFilter, prefEnabled, prefKeyForKind, prefsSummary } from "./notification-prefs";
import { NOTIFICATION_KINDS } from "./notifications/kinds";

/** Splits a PostgREST logic list on its top-level commas. */
function split(list: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < list.length; i++) {
    if (list[i] === "(") depth++;
    else if (list[i] === ")") depth--;
    else if (list[i] === "," && depth === 0) {
      out.push(list.slice(start, i));
      start = i + 1;
    }
  }
  out.push(list.slice(start));
  return out;
}

/** Evaluates the subset of PostgREST logic grammar mutedKindFilter emits. */
function holds(kind: string, term: string): boolean {
  const group = term.match(/^(and|or)\((.*)\)$/);
  if (group) {
    const parts = split(group[2]).map((part) => holds(kind, part));
    return group[1] === "and" ? parts.every(Boolean) : parts.some(Boolean);
  }
  const notIn = term.match(/^kind\.not\.in\.\((.*)\)$/);
  if (notIn) return !notIn[1].split(",").includes(kind);
  const isIn = term.match(/^kind\.in\.\((.*)\)$/);
  if (isIn) return isIn[1].split(",").includes(kind);
  const notLike = term.match(/^kind\.not\.like\.(.*)\*$/);
  if (notLike) return !kind.startsWith(notLike[1]);
  throw new Error(`unexpected term ${term}`);
}

/** Preferences for a channel other than in-app, governing no in-app kind. */
const EMAIL_ONLY = new Set(["saved_search_emails"]);

const KINDS = [...NOTIFICATION_KINDS.map((k) => k.kind), "order_refunded", "offer_expired", "brand_new_kind"];

describe("mutedKindFilter", () => {
  it("filters nothing when nothing is muted", () => {
    expect(mutedKindFilter(null)).toBeNull();
    expect(mutedKindFilter({ reviews: true })).toBeNull();
  });

  // Every single mute and a few combinations must agree with kindIsShown,
  // the in-memory rule the bell badge still uses.
  const combos: Record<string, boolean>[] = [
    ...NOTIFICATION_PREFS.map((p) => ({ [p.key]: false })),
    { offers_sales: false, order_updates: false },
    { reviews: false, order_updates: false },
    Object.fromEntries(NOTIFICATION_PREFS.map((p) => [p.key, false])),
  ];
  for (const prefs of combos) {
    it(`agrees with kindIsShown for ${JSON.stringify(prefs)}`, () => {
      const filter = mutedKindFilter(prefs);
      // Only a channel preference that governs no in-app kind filters nothing.
      expect(filter === null).toBe(Object.keys(prefs).every((key) => EMAIL_ONLY.has(key)));
      for (const kind of KINDS) {
        // `.or(filter)` sends `or=(filter)`.
        const shown = filter === null ? true : holds(kind, `or(${filter})`);
        expect([kind, shown]).toEqual([kind, kindIsShown(prefs, kind)]);
      }
    });
  }
});

describe("saved-search emails (N78)", () => {
  it("is on unless exactly false, like every preference and like the digest admission's SQL", () => {
    expect(prefEnabled(null, "saved_search_emails")).toBe(true);
    expect(prefEnabled({}, "saved_search_emails")).toBe(true);
    expect(prefEnabled({ saved_search_emails: true }, "saved_search_emails")).toBe(true);
    expect(prefEnabled({ saved_search_emails: "false" }, "saved_search_emails")).toBe(true);
    expect(prefEnabled({ saved_search_emails: false }, "saved_search_emails")).toBe(false);
  });

  it("turning the emails off leaves every in-app notification shown", () => {
    expect(mutedKindFilter({ saved_search_emails: false })).toBeNull();
    for (const kind of KINDS) expect([kind, kindIsShown({ saved_search_emails: false }, kind)]).toEqual([kind, true]);
  });

  it("is a toggle on the settings page, beside the in-app saved-search one", () => {
    const keys = NOTIFICATION_PREFS.filter((p) => p.group === "Buying and selling").map((p) => p.key);
    expect(keys.indexOf("saved_search_emails")).toBe(keys.indexOf("saved_searches") + 1);
    expect(prefKeyForKind("saved_search")).toBe("saved_searches");
  });
});

describe("new parts from sellers you follow (PRD 2026-12 B-2)", () => {
  it("has its own switch on the settings page, in the Buying and selling group", () => {
    const pref = NOTIFICATION_PREFS.find((p) => p.key === "followed_sellers");
    expect(pref).toMatchObject({ group: "Buying and selling", label: "New parts from sellers you follow" });
    expect(prefKeyForKind("followed_seller_listing")).toBe("followed_sellers");
  });

  it("is on unless exactly false, the rule the database applies when it writes the notice", () => {
    expect(prefEnabled(null, "followed_sellers")).toBe(true);
    expect(prefEnabled({}, "followed_sellers")).toBe(true);
    expect(prefEnabled({ saved_searches: false }, "followed_sellers")).toBe(true);
    expect(prefEnabled({ followed_sellers: "false" }, "followed_sellers")).toBe(true);
    expect(prefEnabled({ followed_sellers: false }, "followed_sellers")).toBe(false);
  });

  it("switched off, hides its own kind and nothing else", () => {
    const prefs = { followed_sellers: false };
    expect(mutedKindFilter(prefs)).toBe("and(kind.not.in.(followed_seller_listing))");
    for (const kind of KINDS) expect([kind, kindIsShown(prefs, kind)]).toEqual([kind, kind !== "followed_seller_listing"]);
  });

  it("is not governed by the saved-search switch: a member can have one without the other", () => {
    expect(kindIsShown({ saved_searches: false }, "followed_seller_listing")).toBe(true);
    expect(kindIsShown({ followed_sellers: false }, "saved_search")).toBe(true);
  });
});

describe("the Notifications row's summary in Settings (7.2)", () => {
  it("says all on, all off, or what differs, each name once", () => {
    expect(prefsSummary({})).toBe("All on");
    expect(prefsSummary(Object.fromEntries(NOTIFICATION_PREFS.map((p) => [p.key, false])))).toBe("All off");
    expect(prefsSummary({ listing_saves: false, car_engagement: false })).toBe("On, except saves and likes");
    expect(prefsSummary({ questions: false, reviews: false })).toBe("On, except questions and reviews");
    const onlyQuestions = Object.fromEntries(NOTIFICATION_PREFS.map((p) => [p.key, p.key === "questions"]));
    expect(prefsSummary(onlyQuestions)).toBe("Off, except questions");
    expect(prefsSummary({ questions: false, reviews: false, offers_sales: false, order_updates: false })).toBe("Some on, some off");
  });
});
