import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { ListingCardData } from "@/components/ui";
import type { HomeCar, WallData } from "@/lib/home/reads";
import type { WallState } from "@/lib/home/rules";
import { CATEGORIES } from "@/lib/marketplace/taxonomy";

const state = vi.hoisted(() => ({
  wall: null as unknown,
  viewer: { id: "me" } as { id: string } | null,
  params: {} as Record<string, string>,
}));

vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`redirect:${to}`);
  },
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/home",
  useSearchParams: () => new URLSearchParams(),
  unstable_rethrow: () => {},
}));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ "x-nonce": "nonce-of-this-request" }) }));
vi.mock("@/lib/supabase/page-context", () => ({
  getPageClient: async () => ({}),
  getViewer: async () => state.viewer,
}));
// The wall's reads stand in; the state is read from the address for real.
vi.mock("@/lib/home/reads", () => ({
  readWall: async (_client: unknown, _viewer: string, readState: (cars: HomeCar[]) => WallState) => {
    const wall = state.wall as WallData;
    return { ...wall, state: readState(wall.cars) };
  },
}));
vi.mock("./actions", () => ({ loadMoreWall: vi.fn() }));

const { default: HomePage } = await import("./page");

const m3: HomeCar = {
  id: "car-m3",
  slug: "m3",
  make: "BMW",
  model: "M3",
  year: 2003,
  cover_image_url: null,
  created_at: "2026-01-01T00:00:00+00:00",
  catalog_make_id: 12,
  catalog_model_id: 340,
};

function part(id: string, title: string, extra: Partial<ListingCardData> = {}): ListingCardData {
  return {
    id,
    title,
    price_cents: 12000,
    condition: "used",
    location: null,
    cover_url: null,
    seller_id: "seller-1",
    seller: { name: "Kaito", username: "kaito" },
    ...extra,
  };
}

function wall(over: Partial<WallData> = {}): WallData {
  return {
    cards: [
      part("p1", "Coilovers", { fit: { kind: "seller_stated", car: { year: 2003, make: "BMW", model: "M3" } } }),
      part("p2", "Bucket seats", { shown_because: "You follow Kaito" }),
      part("p3", "Roof rack"),
    ],
    cursor: null,
    incomplete: false,
    cars: [m3],
    identity: "c".repeat(64),
    followCount: 1,
    plan: { car: null, unmatched: false },
    count: null,
    sellers: [],
    kinds: Promise.resolve(null),
    ...over,
  };
}

const render = async () => renderToStaticMarkup(await HomePage({ searchParams: Promise.resolve(state.params) }));
/** The page with its spans taken out: the band sets a car's name on two lines, a span each. */
const unspanned = (html: string) => html.replace(/<\/?span[^>]*>/g, "");
const text = (html: string) => html.replace(/<[^>]+>/g, "").replace(/&#x27;/g, "'");

describe("Home, as a member sees it (H-15 to H-21)", () => {
  beforeEach(() => {
    state.viewer = { id: "me" };
    state.params = {};
    state.wall = wall();
  });

  it("sends a visitor to sign in", async () => {
    state.viewer = null;
    await expect(render()).rejects.toThrow("redirect:/login");
  });

  it("is a sentence, whose parts, the kinds, then the parts: no sections, no feed, no side column", async () => {
    const html = await render();
    const h1 = html.indexOf("<h1");
    const band = html.indexOf('aria-label="Whose parts to show"');
    const kinds = html.indexOf('aria-label="What kind of part"');
    const parts = html.indexOf('aria-label="Parts for sale"');
    expect([h1, band, kinds, parts].every((at) => at > 0)).toBe(true);
    expect([h1, band, kinds, parts]).toEqual([h1, band, kinds, parts].sort((a, b) => a - b));
    expect(text(html)).toContain("Shop all parts for sale");
    expect(html).not.toMatch(/\/explore|feedcard|\?tab=|homesec|deck--main|aria-label="Your cars"/);
    for (const title of ["Coilovers", "Bucket seats", "Roof rack"]) expect(html).toContain(title);
  });

  it("each card says why it is there, and only a stated fit says Fits (H-19)", async () => {
    const html = await render();
    expect(html).toContain("Fits your 2003 BMW M3");
    expect(html.match(/Fits your/g)).toHaveLength(1);
    expect(html).toContain("You follow Kaito");
  });

  it("offers the six kinds, none current while none is chosen, and Clear only keeps its room (H-15)", async () => {
    const html = await render();
    for (const category of CATEGORIES) expect(html, category.slug).toContain(category.label.replace(/&/g, "&amp;"));
    expect(html).not.toContain("All kinds");
    const kinds = html.slice(html.indexOf('aria-label="What kind of part"'));
    expect(kinds.slice(0, kinds.indexOf("</div>"))).not.toContain('aria-current="true"');
    // Clear keeps its room, so the sentence never changes height, but it is
    // not there to use: hidden, out of the tab order and inert (round 9).
    const clear = /<a([^>]*)>\s*Clear\s*<\/a>/.exec(html)?.[1] ?? "";
    expect(clear).toMatch(/aria-hidden="true"/);
    expect(clear).toMatch(/tabindex="-1"/i);
    expect(clear).toMatch(/\binert\b/);
    expect(clear).toMatch(/is-off/);
  });

  it("a kind chosen is the current one, and the one Clear follows the sentence's last word", async () => {
    state.params = { cat: CATEGORIES[1].slug };
    const html = await render();
    expect(html).toMatch(new RegExp(`aria-current="true"[^>]*>.*?${CATEGORIES[1].label}`));
    // Clear is beside the heading, not in it: the page's title is only its words.
    const heading = html.slice(html.indexOf("<h1"), html.indexOf("</h1>") + 5);
    expect(text(heading)).toBe(`${CATEGORIES[1].label} parts for sale`);
    // After the sentence's last word, in the same flow.
    expect(html.slice(html.indexOf("</h1>"))).toMatch(/^<\/h1>(?:\s|<!-- -->)*<a[^>]*>\s*Clear\s*<\/a>/);
    // The only Clear on Home: none in the bar.
    expect(html.match(/>\s*Clear\s*<\/a>/g)).toHaveLength(1);
  });

  it("every choice is a link the server draws with its own address, so a tap before the script is ready still lands", async () => {
    state.params = { whose: "car:m3", cat: "engine" };
    state.wall = wall({ plan: { car: m3, unmatched: false }, count: 7 });
    const html = unspanned(await render()).replace(/&amp;/g, "&");
    const address = (name: string) => new RegExp(`<a[^>]*href="([^"]+)"[^>]*>(?:(?!</a>).)*${name}`).exec(html)?.[1];
    expect(address("All parts")).toBe("/home?cat=engine");
    expect(address("2003 BMW M3")).toBe("/home?whose=car%3Am3&cat=engine");
    expect(address("Following")).toBe("/home?whose=following&cat=engine");
    expect(address("Performance")).toBe("/home?whose=car%3Am3&cat=performance");
    expect(address("Internals")).toBe("/home?whose=car%3Am3&cat=engine&sub=internals");
    expect(address("Clear")).toBe("/home");
  });

  it("notes an early tap from its own page, in a script that carries the request's nonce", async () => {
    const html = await render();
    expect(html).toMatch(/<script nonce="nonce-of-this-request">[^<]*drvnEarlyTap/);
  });

  it("each kind's button says its full name, once, at every width (Neil, 26 December 2026)", async () => {
    const html = await render();
    const start = html.indexOf('aria-label="What kind of part"');
    const row = html.slice(start, html.indexOf("</a></div>", start));
    const names = row.split("</a>").map((link) => text(link.slice(link.indexOf("<a")))).filter(Boolean);
    expect(names).toEqual(CATEGORIES.map((c) => c.label.replace(/&/g, "&amp;")));
  });

  it("the sentence calls a kind by one word, said naturally (round 9)", async () => {
    state.params = { cat: "brakes-suspension" };
    const html = await render();
    const heading = html.slice(html.indexOf("<h1"), html.indexOf("</h1>") + 5);
    expect(text(heading)).toBe("Brake parts for sale");
  });

  it("a kind chosen shows which exactly, and says it in the sentence", async () => {
    const category = CATEGORIES[0];
    state.params = { cat: category.slug };
    const html = await render();
    expect(html).toContain(`aria-label="Which ${category.label.replace(/&/g, "&amp;")} part"`);
    expect(text(html)).toContain(`${category.label} parts for sale`);
  });

  it("one car chosen: its count and its name, the current one in the band", async () => {
    state.params = { whose: "car:m3" };
    state.wall = wall({ plan: { car: m3, unmatched: false }, count: 7 });
    const html = await render();
    expect(text(html)).toContain("7 parts for your 2003 BMW M3");
    expect(unspanned(html)).toMatch(/aria-current="true"[^>]*>(?:(?!<\/a>).)*2003 BMW M3/);
  });

  it("at the end it says that is everything and offers to widen, never while more is coming (H-20)", async () => {
    state.params = { whose: "car:m3", cat: CATEGORIES[0].slug };
    state.wall = wall({ plan: { car: m3, unmatched: false }, count: 3 });
    let html = await render();
    expect(text(html)).toContain("That is everything in Performance shown for your 2003 BMW M3.");
    expect(text(html)).toContain("See Performance for every car");
    expect(text(html)).toContain("Everything for this car");
    state.wall = wall({ cursor: "more" });
    html = await render();
    expect(text(html)).not.toContain("That is everything");
    expect(text(html)).toContain("Show more");
  });

  it("does not say that is everything when a part of the wall could not be read", async () => {
    state.wall = wall({ incomplete: true });
    expect(text(await render())).not.toContain("That is everything");
  });

  it("never says there is nothing from sellers you follow when their parts could not be read", async () => {
    state.params = { whose: "following" };
    state.wall = wall({ cards: [], incomplete: true, followCount: 3 });
    const said = text(await render());
    expect(said).not.toMatch(/No parts/);
    expect(said).not.toContain("Nothing is for sale right now");
  });

  it("with nothing for what is chosen, the sentence says so", async () => {
    const kind = CATEGORIES[1];
    state.params = { whose: "car:m3", cat: kind.slug };
    state.wall = wall({ cards: [], plan: { car: m3, unmatched: false }, count: 0 });
    const html = await render();
    expect(text(html).replace(/&amp;/g, "&")).toContain(`No ${kind.label} parts for your 2003 BMW M3`);
  });

  it("a member with no car is asked what they drive, once, as an offer (H-11)", async () => {
    state.wall = wall({ cars: [] });
    const html = await render();
    expect(text(html)).toContain("Shop all parts for sale");
    expect(html).toMatch(/What do you drive\? <a[^>]*href="\/garage"[^>]*>Add your car<\/a>/);
    expect(html).toContain("Roof rack");
  });

  it("following nobody shows sellers to follow instead of an empty wall (H-21)", async () => {
    state.params = { whose: "following" };
    state.wall = wall({
      cards: [],
      followCount: 0,
      sellers: [{ id: "s2", username: "felix", display_name: "Felix Brandt", avatar_url: null, meta: "Owns your model" }],
    });
    const html = await render();
    expect(text(html)).toContain("You follow no one yet");
    expect(html).toContain("Sellers to follow");
    expect(html).toContain("Felix Brandt");
    expect(html).toContain("Owns your model");
    expect(text(html)).not.toMatch(/parts? for sale/);
    // No photo: the first letter of the name, as a face is everywhere.
    expect(html).toMatch(/class="monogram[^"]*"[^>]*>F</);
    expect(html).not.toContain('aria-label="Parts for sale"');
  });

  it("a car the catalogue does not know claims nothing and points to the Garage", async () => {
    state.params = { whose: "car:m3" };
    state.wall = wall({ cards: [], plan: { car: m3, unmatched: true } });
    const html = await render();
    expect(text(html)).toContain("No part can be matched to your 2003 BMW M3");
    expect(html).toContain('href="/garage?car=car-m3"');
    expect(html).not.toContain('aria-label="Parts for sale"');
  });
});
