// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * What the sell form posts, field by field, in each way it opens (6.3).
 * The server reads names and values (`readListingFields`), so a change to
 * how the form looks must never change what it sends. Each list here was
 * read from the form before 6.3 changed it, and must hold after.
 */

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock("next/navigation", () => ({ unstable_rethrow: () => {}, useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock("./actions", () => ({ checkListingEdit: vi.fn(), createListing: vi.fn(), updateListing: vi.fn() }));
vi.mock("@/lib/media-staging", () => ({ deleteStagedIfUnconsumed: vi.fn() }));
vi.mock("@/lib/media-upload", () => ({ uploadImages: vi.fn() }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
// jsdom draws no layout: the band's Ruler watches sizes, which here never change.
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

const { SellForm } = await import("./sell-form");
type Props = Parameters<typeof SellForm>[0];
type ListingDraft = NonNullable<Props["listing"]>;

const USER = "00000000-0000-4000-8000-000000000001";
const CARS = [
  { id: "car-1", make: "Lotus", model: "Emira", year: 2024 },
  { id: "car-2", make: "Honda", model: "S2000", year: 2004 },
];
const PHOTO = { url: "https://example.test/p/1.jpg", alt: "The part", width: 1200, height: 900 };

let root: Root | null = null;
let host: HTMLDivElement;

beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
});
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  host.remove();
});

/** Everything the form would send, as [name, value], sorted by name: the
 *  server reads fields by name, never by place, and 6.3 moves fields around.
 *  A field added, lost or changed still fails. */
function posted(props: Partial<Props>): [string, string][] {
  act(() => {
    root = createRoot(host);
    root.render(<SellForm cars={CARS} makes={["Lotus", "Honda"]} userId={USER} {...props} />);
  });
  const form = host.querySelector("form");
  if (!form) throw new Error("no form");
  return byName([...new FormData(form).entries()].map(([name, value]) => [name, String(value)] as [string, string]));
}

const byName = (entries: [string, string][]) => [...entries].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));

describe("what the sell form posts (6.3)", () => {
  it("a plain new listing", () => {
    expect(posted({})).toEqual(byName(A_NEW_LISTING));
  });

  it("a part off a mod line, from the garage", () => {
    expect(
      posted({
        initialValues: {
          origin: "garage",
          carId: "car-1",
          modItemId: "mod-1",
          title: "Öhlins Road & Track coilovers",
          brand: "Öhlins",
          category: "brakes-suspension",
          subcategory: "coilovers",
          partNumber: "LOS MU00",
          fitment: [{ make: "Lotus", model: "Emira", year_start: 2024, year_end: 2024 }],
        },
      }),
    ).toEqual(byName(FROM_A_MOD));
  });

  it("an imported listing, under review", () => {
    expect(
      posted({
        initialValues: {
          origin: "import",
          title: "BBS LM 18in",
          category: "wheels-tires",
          condition: "used",
          description: "Four wheels.",
          price: "1450.00",
          shipping: "120.00",
          allowsCollection: true,
          location: "Portland, OR",
          compatibilityNotes: "5x120",
          images: [PHOTO],
          importReview: { id: "import-1", sourceLabel: "the listing you pasted", issues: [] },
        },
      }),
    ).toEqual(byName(FROM_AN_IMPORT));
  });

  it("an edit of a live listing, shipped by DRVN, graded, with the agent on", () => {
    expect(
      posted({
        canPublish: true,
        agentBeta: true,
        agentStamp: "0123456789abcdef0123456789abcdef",
        drvnShipping: { enabled: true, profileReady: true },
        listingAgent: { targetCents: 140000, style: "firm", acknowledged: true },
        listing: {
          id: "listing-1",
          title: "BBS LM 18in",
          description: "Four wheels.",
          category: "wheels-tires",
          subcategory: null,
          condition: "used",
          grade: "b",
          condition_checklist: { straight: "yes", no_curb: "no" },
          part_number: "LM-180",
          brand: "BBS",
          part_miles: 12000,
          part_miles_unit: "km",
          price_cents: 145000,
          shipping_cents: 0,
          shipping_mode: "drvn",
          weight_oz: 640,
          length_in: 20,
          width_in: 20,
          height_in: 12,
          offer_floor_cents: 120000,
          show_offer_floor: true,
          allows_collection: false,
          location: "Portland, OR",
          compatibility_notes: null,
          source_car_id: "car-2",
          status: "active",
          updated_at: "2026-12-16T10:00:00.000Z",
          images: [PHOTO],
          fitments: [{ make: "Honda", model: "S2000", year_start: 2000, year_end: 2009 }],
          alt_part_numbers: ["LM180", "LM-18"],
        },
      }),
    ).toEqual(byName(AN_EDIT));
  });

  // 6.3d made seven selects into radio groups. A radio group with nothing
  // chosen would post no key, where a select on "Choose…" posted `key=""`;
  // the server reads both the same (readListingFields), and the form keeps
  // the select's way, so each says which it sends with nothing picked.
  it("with nothing picked, each choice posts what its select did", () => {
    const sent = new Map(posted({}));
    // An empty value: a category not yet chosen, no grade, no source car.
    expect(sent.get("category")).toBe("");
    expect(sent.get("grade")).toBe("");
    expect(sent.get("source_car_id")).toBe("");
    // Always one chosen: a default stands in.
    expect(sent.get("condition")).toBe("used");
    expect(sent.get("part_miles_unit")).toBe("mi");
    expect(sent.get("shipping_mode")).toBe("flat");
    // No key: part type is offered only once a category is chosen.
    expect(sent.has("subcategory")).toBe(false);
  });

  it("a pickup-only edit, with the agent beta on but the agent off", () => {
    const entries = posted({ agentBeta: true, listing: PICKUP_LISTING });
    expect(entries).toEqual(byName(PICKUP_EDIT));
  });

  // Review finding 5: an agent that couldn't be read is never taken to be
  // off. No switch is posted, so the save leaves the agent as it is.
  it("an edit whose agent couldn't be read posts no agent choice", () => {
    const sent = new Map(posted({ agentBeta: true, agentStamp: null, listing: PICKUP_LISTING }));
    expect(sent.has("agent_present")).toBe(false);
    expect(sent.has("agent_stamp")).toBe(false);
    expect(sent.has("agent_on")).toBe(false);
  });
});

const A_NEW_LISTING: [string, string][] = [
  ["image_urls", "[]"],
  ["title", ""],
  ["category", ""],
  ["condition", "used"],
  ["brand", ""],
  ["part_number", ""],
  ["part_miles", ""],
  ["part_miles_unit", "mi"],
  ["alt_part_numbers", ""],
  ["grade", ""],
  ["description", ""],
  ["source_car_id", ""],
  ["fitments", "[]"],
  ["compatibility_notes", ""],
  ["price", ""],
  ["offer_floor", ""],
  ["shipping_mode", "flat"],
  ["shipping", "0.00"],
  ["location", ""],
];

const FROM_A_MOD: [string, string][] = [
  ["image_urls", "[]"],
  ["mod_item_id", "mod-1"],
  ["title", "Öhlins Road & Track coilovers"],
  ["category", "brakes-suspension"],
  ["subcategory", "coilovers"],
  ["condition", "used"],
  ["brand", "Öhlins"],
  ["part_number", "LOS MU00"],
  ["part_miles", ""],
  ["part_miles_unit", "mi"],
  ["alt_part_numbers", ""],
  ["grade", ""],
  ["description", ""],
  ["source_car_id", "car-1"],
  ["fitments", "[{\"make\":\"Lotus\",\"model\":\"Emira\",\"year_start\":2024,\"year_end\":2024}]"],
  ["compatibility_notes", ""],
  ["price", ""],
  ["offer_floor", ""],
  ["shipping_mode", "flat"],
  ["shipping", "0.00"],
  ["location", ""],
];

const FROM_AN_IMPORT: [string, string][] = [
  ["image_urls", "[{\"url\":\"https://example.test/p/1.jpg\",\"alt\":\"The part\",\"width\":1200,\"height\":900}]"],
  ["import_id", "import-1"],
  ["title", "BBS LM 18in"],
  ["category", "wheels-tires"],
  ["subcategory", ""],
  ["condition", "used"],
  ["brand", ""],
  ["part_number", ""],
  ["part_miles", ""],
  ["part_miles_unit", "mi"],
  ["alt_part_numbers", ""],
  ["grade", ""],
  ["description", "Four wheels."],
  ["source_car_id", ""],
  ["fitments", "[]"],
  ["compatibility_notes", "5x120"],
  ["price", "1450.00"],
  ["offer_floor", ""],
  ["shipping_mode", "flat"],
  ["shipping", "120.00"],
  ["location", "Portland, OR"],
  ["allows_collection", "on"],
];

const AN_EDIT: [string, string][] = [
  ["image_urls", "[{\"url\":\"https://example.test/p/1.jpg\",\"alt\":\"The part\",\"width\":1200,\"height\":900}]"],
  ["id", "listing-1"],
  ["expected_updated_at", "2026-12-16T10:00:00.000Z"],
  ["title", "BBS LM 18in"],
  ["category", "wheels-tires"],
  ["subcategory", ""],
  ["condition", "used"],
  ["brand", "BBS"],
  ["part_number", "LM-180"],
  ["part_miles", "12000"],
  ["part_miles_unit", "km"],
  ["alt_part_numbers", "LM180, LM-18"],
  ["grade", "b"],
  ["chk_straight", "yes"],
  ["chk_no_curb", "no"],
  ["attest_accurate", "on"],
  ["description", "Four wheels."],
  ["source_car_id", "car-2"],
  ["fitments", "[{\"make\":\"Honda\",\"model\":\"S2000\",\"year_start\":2000,\"year_end\":2009}]"],
  ["compatibility_notes", ""],
  ["price", "1450.00"],
  ["agent_present", "1"],
  ["agent_stamp", "0123456789abcdef0123456789abcdef"],
  ["agent_on", "on"],
  ["offer_floor", "1200.00"],
  ["agent_target", "1400.00"],
  ["show_offer_floor", "on"],
  ["agent_style", "firm"],
  ["agent_ack", "on"],
  ["shipping_mode", "drvn"],
  ["weight_oz", "640"],
  ["length_in", "20"],
  ["width_in", "20"],
  ["height_in", "12"],
  ["location", "Portland, OR"],
];

const PICKUP_LISTING = {
  id: "listing-2",
  title: "Seats",
  description: null,
  category: "interior-lighting",
  subcategory: null,
  condition: "new",
  grade: null,
  condition_checklist: null,
  part_number: null,
  brand: null,
  part_miles: null,
  part_miles_unit: null,
  price_cents: 50000,
  shipping_cents: 0,
  shipping_mode: "pickup_only",
  offer_floor_cents: null,
  allows_collection: true,
  location: null,
  compatibility_notes: null,
  source_car_id: null,
  status: "draft",
  images: [],
  fitments: [],
} satisfies ListingDraft;

const PICKUP_EDIT: [string, string][] = [
  ["image_urls", "[]"],
  ["id", "listing-2"],
  ["title", "Seats"],
  ["category", "interior-lighting"],
  ["subcategory", ""],
  ["condition", "new"],
  ["brand", ""],
  ["part_number", ""],
  ["alt_part_numbers", ""],
  ["description", ""],
  ["source_car_id", ""],
  ["fitments", "[]"],
  ["compatibility_notes", ""],
  ["price", "500.00"],
  ["offer_floor", ""],
  ["agent_present", "1"],
  ["agent_stamp", "none"],
  ["shipping_mode", "pickup_only"],
  ["location", ""],
];
