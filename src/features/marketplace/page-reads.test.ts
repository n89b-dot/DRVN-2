import { beforeEach, describe, expect, it, vi } from "vitest";

const { started, never, starts } = vi.hoisted(() => {
  const started: string[] = [];
  const never = new Promise<never>(() => {});
  return { started, never, starts: (name: string) => () => { started.push(name); return never; } };
});

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({ redirect: vi.fn(), useRouter: vi.fn(), usePathname: vi.fn(), useSearchParams: vi.fn() }));
vi.mock("@/lib/vehicles/catalog", () => ({ resolveVehicleFilter: starts("the car's name") }));
vi.mock("@/lib/marketplace/query", async (real) => ({ ...(await real<object>()), fetchListings: starts("parts") }));
vi.mock("@/lib/marketplace/front", () => ({ readFront: starts("front"), emptyForCar: starts("empty") }));
vi.mock("@/lib/marketplace/live-places", () => ({ livePlaces: starts("places") }));
let brands: Promise<{ brand: string; total: number }[]>;
vi.mock("@/lib/marketplace/live-brands", () => ({ liveBrands: () => { started.push("brands"); return brands; } }));
vi.mock("@/lib/supabase/public", () => ({ createPublicClient: () => ({
  from: () => ({ select: () => ({ eq: starts("conditions") }) }),
  rpc: starts("counts"),
}) }));
vi.mock("@/lib/supabase/page-context", () => {
  // The garage's own reads, which never answer here.
  const table: Record<string, unknown> = { then: () => {} };
  for (const step of ["select", "eq", "maybeSingle"]) table[step] = () => table;
  const client = { from: (name: string) => { started.push(name); return table; } };
  return { getPageClient: async () => client, getPublicPageClient: async () => client, getViewer: async () => ({ id: "viewer" }) };
});

import { MarketplacePageContent } from "./page-content";

const settle = () => new Promise((resolve) => setTimeout(resolve, 5));

describe("the Marketplace asks for its parts first (M-1)", () => {
  beforeEach(() => { started.length = 0; brands = never; });

  it("starts a list's reads while the garage and the car's name are still loading", async () => {
    void MarketplacePageContent({ raw: { vehicle: "1-2" }, categorySlug: "engine" });
    await settle();
    expect(started).toEqual(expect.arrayContaining(["the car's name", "cars", "brands", "parts", "conditions", "places", "empty"]));
  });

  it("starts the front's reads the same way", async () => {
    void MarketplacePageContent({ raw: { vehicle: "1-2" } });
    await settle();
    expect(started).toEqual(expect.arrayContaining(["the car's name", "cars", "front"]));
  });

  it("waits only for a chosen brand's spelling", async () => {
    let known!: (value: { brand: string; total: number }[]) => void;
    brands = new Promise((resolve) => { known = resolve; });
    void MarketplacePageContent({ raw: { brand: "ohlins" }, categorySlug: "engine" });
    await settle();
    expect(started).not.toContain("parts");
    known([{ brand: "Öhlins", total: 3 }]);
    await settle();
    expect(started).toContain("parts");
  });
});
