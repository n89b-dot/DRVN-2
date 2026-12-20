import { renderToStaticMarkup } from "react-dom/server";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The front door (`/`, Tuner 6.5): a failed read of the parts for sale is
 * said, never drawn as an empty shop; with nothing for sale the section is
 * left out; every promise comes from the constant or setting that keeps it;
 * importing is offered only while it is on; nothing counts parts or claims a
 * fit.
 */

const mocks = vi.hoisted(() => ({
  listings: vi.fn(),
  hydrate: vi.fn(),
  policy: vi.fn(),
  aiMode: vi.fn(),
  selected: [] as string[],
}));

function query() {
  const builder: Record<string, unknown> = {};
  for (const method of ["eq", "order", "limit"]) builder[method] = () => builder;
  builder.select = (columns: string) => {
    mocks.selected.push(columns);
    return builder;
  };
  builder.then = (resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) =>
    Promise.resolve(mocks.listings()).then(resolve, reject);
  return builder;
}

vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));
vi.mock("next/link", () => ({
  default: ({ href, children, className }: { href: string; children: ReactNode; className?: string }) => (
    <a href={href} className={className}>
      {children}
    </a>
  ),
}));
vi.mock("next/image", () => ({ default: ({ alt }: { alt: string }) => <span role="img" aria-label={alt} /> }));
vi.mock("@/lib/supabase/public", () => ({ createPublicClient: () => ({ from: () => query() }) }));
vi.mock("@/lib/marketplace/query", () => ({
  CARD_COLUMNS: "id, title, price_cents, shipping_cents, shipping_mode, allows_collection, seller_id, source_car_id",
  hydrateListingCards: mocks.hydrate,
}));
vi.mock("@/lib/monitoring", () => ({ reportError: vi.fn() }));
vi.mock("@/lib/listing-import/config", () => ({ resolveImportConfig: () => ({ aiMode: mocks.aiMode() }) }));
vi.mock("@/lib/payments/payout-hold", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/payments/payout-hold")>()),
  readPayoutHoldPolicy: mocks.policy,
}));
vi.mock("@/features/marketplace/vehicle-filter-field", () => ({ VehicleFilterField: () => <span>vehicle</span> }));
vi.mock("@/components/ui", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/components/ui")>()),
  LivesheetBar: () => <nav>bar</nav>,
  BottomNav: ({ items }: { items: { href: string; label: string }[] }) => (
    <nav aria-label="Main">
      {items.map((item) => (
        <a key={item.href} href={item.href}>
          {item.label}
        </a>
      ))}
    </nav>
  ),
  SuggestingSearchField: ({ label }: { label: string }) => <input aria-label={label} />,
}));
vi.mock("@/components/commerce", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/components/commerce")>()),
  PartCard: ({ part }: { part: { title: string } }) => <article>{part.title}</article>,
}));

const { default: LandingPage } = await import("./page");

const card = (id: string) => ({ id, title: `Part ${id}` });

async function render() {
  return renderToStaticMarkup(await LandingPage());
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.listings.mockReturnValue({ data: [{ id: "a" }, { id: "b" }], error: null });
  mocks.hydrate.mockImplementation(async (_client: unknown, rows: { id: string }[]) => rows.map((row) => card(row.id)));
  mocks.policy.mockResolvedValue({ mode: "fixed", holdDays: 2 });
  mocks.aiMode.mockReturnValue("anthropic");
});

describe("front door (Tuner 6.5)", () => {
  it("reads in three blocks: the intro with its two buttons and the categories, What do you drive?, then For sale now", async () => {
    const html = await render();
    const at = (text: string) => {
      const index = html.indexOf(text);
      expect(index, text).toBeGreaterThan(-1);
      return index;
    };
    const intro = at("Shop parts for what you drive");
    // The pitch leads with fit and buyer protection (F-1, round 9, 13).
    expect(html).toMatch(/Shop parts for what you drive, and every order is covered by <a[^>]*href="\/protection"[^>]*>buyer protection<\/a>\./);
    expect(at("buyer protection</a>.")).toBeLessThan(at("Shop all parts"));
    expect(at("Shop all parts")).toBeGreaterThan(intro);
    expect(at('aria-label="Categories"')).toBeGreaterThan(at("Shop all parts"));
    expect(at('id="door-drive"')).toBeGreaterThan(at('aria-label="Categories"'));
    expect(at("Show parts")).toBeGreaterThan(at('id="door-drive"'));
    expect(at("For sale now")).toBeGreaterThan(at("Show parts"));
    // The intro's grey Sell my parts is the Selling card's sign-up link.
    expect(html).toContain('href="/signup?next=%2Fsell"');
    expect(html).toContain("Fitment is always the seller&#x27;s word, so check it against your car.");
  });

  it("draws the newest parts under For sale now", async () => {
    const html = await render();
    expect(html).toContain("For sale now");
    expect(html).toContain("Part a");
    expect(html).toContain("Part b");
  });

  it("reads the parts with the Marketplace card's fields, delivery and pickup among them (M-14)", async () => {
    mocks.selected.length = 0;
    await render();
    expect(mocks.selected[0]).toMatch(/^id, title, price_cents, shipping_cents, shipping_mode, allows_collection, seller_id, source_car_id, status$/);
  });

  it("says when the parts couldn't be read, and never draws it as empty", async () => {
    mocks.listings.mockReturnValue({ data: null, error: { message: "down" } });
    const html = await render();
    expect(html).toContain("Couldn&#x27;t load the parts for sale");
    expect(html).not.toContain("Part a");
  });

  it("says so too when the cards can't be built", async () => {
    mocks.hydrate.mockRejectedValue(new Error("down"));
    expect(await render()).toContain("Couldn&#x27;t load the parts for sale");
  });

  it("leaves For sale now out when nothing is for sale", async () => {
    mocks.listings.mockReturnValue({ data: [], error: null });
    const html = await render();
    expect(html).not.toContain("For sale now");
    expect(html).not.toContain("Couldn&#x27;t load");
  });

  it("takes the fee, the payout and the window to report a problem from the code that keeps them", async () => {
    const html = await render();
    expect(html).toContain("Free to list, 10% when it sells.");
    // Buying's figure: the window to report a problem, as a Readout.
    expect(html).toMatch(/class="sr-only"[^>]*>30</);
    expect(html).toContain("days from delivery to report a problem.");
    expect(html).toMatch(/days(<!-- -->)? after delivery/);
    expect(html).toMatch(/class="sr-only"[^>]*>2</);
    // The payout's gauge: the needle on day 2 of the 30, its end named.
    expect(html).toContain('style="--at:0.06666666666666667"');
    expect(html).toMatch(/Day (<!-- -->)?30/);
    // Said once, in the Selling panel: the footer doesn't repeat it.
    expect(html.match(/10%/g)).toHaveLength(1);
    expect(html).not.toContain("Payments are handled through DRVN");
  });

  it("follows the owner's payout setting, and says no number when it can't be read", async () => {
    mocks.policy.mockResolvedValue({ mode: "fixed", holdDays: 5 });
    const five = await render();
    expect(five).toMatch(/class="sr-only"[^>]*>5</);
    expect(five).toContain('style="--at:0.16666666666666666"');
    mocks.policy.mockResolvedValue(null);
    const html = await render();
    expect(html).toContain("You&#x27;re paid once the part is delivered.");
    expect(html).not.toMatch(/days(<!-- -->)? after delivery/);
    expect(html).not.toContain("ruler--gauge");
  });

  it("offers importing only while the importer is on", async () => {
    expect(await render()).toContain("Import a listing");
    mocks.aiMode.mockReturnValue("disabled");
    const html = await render();
    expect(html).not.toContain("Import a listing");
    expect(html).not.toContain("Paste the link");
  });

  it("counts no parts and claims no fit", async () => {
    const html = await render();
    expect(html).not.toMatch(/fits your/i);
    expect(html).not.toMatch(/\b\d[\d,]* parts\b/i);
  });

  it("carries the signed-out phone bar: Marketplace, Sell, Join (PRD N-7)", async () => {
    const html = await render();
    expect(html).toMatch(/<nav aria-label="Main"><a href="\/marketplace">Marketplace<\/a><a href="[^"]*">Sell<\/a><a href="\/signup">Join<\/a><\/nav>/);
  });

  it("links only to pages that exist, and never to a removed one", async () => {
    const html = await render();
    expect(html).not.toMatch(/href="\/(explore|posts)/);
    expect(html).not.toContain("A design concept");
  });
});
