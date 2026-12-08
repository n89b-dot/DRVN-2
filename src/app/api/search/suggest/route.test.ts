import { beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, unknown> & { id: string };

const fixture = vi.hoisted(() => ({
  allowed: true,
  address: "203.0.113.9" as string | null,
  calls: [] as { action: string; subject: string }[],
  searches: [] as string[],
  clients: 0,
  /** What each id search answers with. */
  partIds: [] as string[],
  sellers: [] as { id: string; forSale: number }[] | null,
  carIds: [] as string[],
  /** What the visitor's client can read, by table. */
  rows: {} as Record<string, Row[]>,
  /** Every filter each read was built with, by table. */
  reads: {} as Record<string, [string, ...unknown[]][]>,
}));

vi.mock("@/lib/rate-limit", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/rate-limit")>();
  return {
    RATE_LIMITS: actual.RATE_LIMITS,
    allowAction: async (rule: { action: string }, subject: string) => {
      fixture.calls.push({ action: rule.action, subject });
      return fixture.allowed;
    },
  };
});
vi.mock("@/lib/abuse-identity", () => ({
  attributedNetworkIdentity: () => (fixture.address ? `network:${fixture.address}` : null),
  abuseIdentity: () => (fixture.address ? `network:${fixture.address}` : "network:unattributed"),
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => {
    fixture.clients += 1;
    return {
      from: (table: string) => {
        const filters: [string, ...unknown[]][] = [];
        fixture.reads[table] = filters;
        let rows = fixture.rows[table] ?? [];
        const builder: Record<string, unknown> = {};
        builder.select = (...args: unknown[]) => { filters.push(["select", ...args]); return builder; };
        builder.eq = (column: string, value: unknown) => {
          filters.push(["eq", column, value]);
          rows = rows.filter((row) => row[column] === value);
          return builder;
        };
        builder.in = (column: string, values: unknown[]) => {
          filters.push(["in", column, values]);
          rows = rows.filter((row) => values.includes(row[column]));
          return builder;
        };
        builder.then = (resolve: (value: { data: Row[]; error: null }) => unknown) => resolve({ data: rows, error: null });
        return builder;
      },
    };
  },
}));
vi.mock("@/lib/search/provider", () => ({
  getObjectSearchProvider: () => ({
    searchIds: async (domain: string) => { fixture.searches.push(domain); return fixture.carIds; },
  }),
}));
vi.mock("@/lib/search/sellers", () => ({
  searchSellers: async () => { fixture.searches.push("sellers"); return fixture.sellers; },
}));
vi.mock("@/lib/marketplace/search/provider", () => ({
  getSearchProvider: () => ({ searchIds: async () => { fixture.searches.push("parts"); return fixture.partIds; } }),
}));

import { GET } from "./route";

const ask = (q: string) => GET(new Request(`http://localhost/api/search/suggest?q=${encodeURIComponent(q)}`));

beforeEach(() => {
  fixture.allowed = true;
  fixture.address = "203.0.113.9";
  fixture.calls = [];
  fixture.searches = [];
  fixture.clients = 0;
  fixture.partIds = [];
  fixture.sellers = [];
  fixture.carIds = [];
  fixture.rows = {};
  fixture.reads = {};
});

describe("search suggest throttling (N27)", () => {
  it("runs the three searches for a visitor within the limit", async () => {
    const response = await ask("coilovers");
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ q: "coilovers", groups: [] });
    expect(fixture.calls).toEqual([{ action: "search-suggest", subject: "network:203.0.113.9" }]);
    expect(fixture.searches.sort()).toEqual(["car", "parts", "sellers"]);
  });

  it("refuses an over-limit visitor with a controlled 429 before any query", async () => {
    fixture.allowed = false;
    const response = await ask("coilovers");
    expect(response.status).toBe(429);
    expect(response.headers.get("retry-after")).toBe("60");
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual({ q: "coilovers", groups: [], limited: true });
    expect(fixture.clients).toBe(0);
    expect(fixture.searches).toEqual([]);
  });

  it("puts visitors with no trusted address under one shared ceiling", async () => {
    fixture.address = null;
    await ask("coilovers");
    expect(fixture.calls).toEqual([{ action: "search-suggest-shared", subject: "network:unattributed" }]);
  });

  it("answers short and over-long queries without searching or spending quota", async () => {
    for (const q of ["", "a", "  b  ", "x".repeat(81), `  ${"y".repeat(500)}  `]) {
      const response = await ask(q);
      expect(response.status, q.slice(0, 10)).toBe(200);
      const body = await response.json();
      expect(body.groups).toEqual([]);
      expect(body.q.length).toBeLessThanOrEqual(80);
    }
    expect(fixture.calls).toEqual([]);
    expect(fixture.clients).toBe(0);
    expect(fixture.searches).toEqual([]);
  });

  it("still searches a query at the length bound", async () => {
    expect((await ask("z".repeat(80))).status).toBe(200);
    expect(fixture.searches).toHaveLength(3);
  });
});

describe("search suggestions are parts, then sellers, then cars (PRD 2026-12 N-2)", () => {
  const groupsFor = async (q: string) => (await (await ask(q)).json()).groups as { kind: string; label: string; items: { id: string; label: string; sub: string | null; href: string }[] }[];

  beforeEach(() => {
    fixture.partIds = ["part-2", "part-1"];
    fixture.sellers = [{ id: "seller-1", forSale: 4 }, { id: "seller-2", forSale: 1 }];
    fixture.carIds = ["car-1"];
    fixture.rows = {
      listings: [
        { id: "part-1", title: "Coilover top mounts", price_cents: 12000, status: "active" },
        { id: "part-2", title: "Coilovers", price_cents: 95000, status: "active" },
      ],
      profiles: [
        { id: "seller-2", username: "trackday", display_name: null },
        { id: "seller-1", username: "coilover_co", display_name: "Coilover Co" },
      ],
      cars: [{ id: "car-1", slug: "track-golf", make: "Volkswagen", model: "Golf R", year: 2018, is_public: true }],
    };
  });

  it("lists the three groups in that order, each in the order its search ranked", async () => {
    const groups = await groupsFor("coilover");
    expect(groups.map((group) => [group.kind, group.label])).toEqual([
      ["parts", "Parts"],
      ["sellers", "Sellers"],
      ["cars", "Cars"],
    ]);
    expect(groups[0].items).toEqual([
      { id: "part-2", label: "Coilovers", sub: "$950", href: "/listings/part-2" },
      { id: "part-1", label: "Coilover top mounts", sub: "$120", href: "/listings/part-1" },
    ]);
    expect(groups[1].items).toEqual([
      { id: "seller-1", label: "Coilover Co", sub: "4 parts for sale", href: "/u/coilover_co" },
      { id: "seller-2", label: "@trackday", sub: "1 part for sale", href: "/u/trackday" },
    ]);
    expect(groups[2].items).toEqual([{ id: "car-1", label: "2018 Volkswagen Golf R", sub: null, href: "/cars/track-golf" }]);
  });

  it("never searches posts or every member", async () => {
    await groupsFor("coilover");
    expect(fixture.searches).not.toContain("update");
    expect(fixture.searches).not.toContain("profile");
    expect(Object.keys(fixture.reads).sort()).toEqual(["cars", "listings", "profiles"]);
  });

  it("reads parts again as for sale, so one that sold since the search is not suggested", async () => {
    fixture.rows.listings[1].status = "sold";
    const groups = await groupsFor("coilover");
    expect(fixture.reads.listings).toContainEqual(["eq", "status", "active"]);
    expect(groups[0].items.map((item) => item.id)).toEqual(["part-1"]);
  });

  it("drops a seller the visitor cannot read, and shows no group with nothing in it", async () => {
    fixture.rows.profiles = [];
    fixture.partIds = [];
    fixture.carIds = [];
    expect(await groupsFor("coilover")).toEqual([]);
  });

  it("shows the other groups when one search cannot answer", async () => {
    fixture.sellers = null;
    const groups = await groupsFor("coilover");
    expect(groups.map((group) => group.kind)).toEqual(["parts", "cars"]);
  });
});
