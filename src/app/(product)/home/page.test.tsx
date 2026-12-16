import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { ListingCardData } from "@/components/ui";
import type { HomeCar, HomeData } from "@/lib/home/reads";
import { emptySellerRun, homePlan } from "@/lib/home/rules";
import { CATEGORIES } from "@/lib/marketplace/taxonomy";

const state = vi.hoisted(() => ({ home: null as unknown, viewer: { id: "me" } as { id: string } | null }));

vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`redirect:${to}`);
  },
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/home",
  useSearchParams: () => new URLSearchParams(),
  unstable_rethrow: () => {},
}));
vi.mock("@/lib/supabase/page-context", () => ({
  getPageClient: async () => ({}),
  getViewer: async () => state.viewer,
}));
vi.mock("@/lib/home/reads", () => ({ loadHome: async () => state.home, loadHomeSectionPage: vi.fn() }));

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

function home(over: Partial<HomeData> = {}): HomeData {
  return {
    name: "Marisol Vega",
    plan: homePlan({ carCount: 1, followCount: 1 }),
    carCount: 1,
    cars: [{ car: m3, href: "/marketplace?vehicle=12-340&vyear=2003", count: 7 }],
    blocks: [
      {
        car: m3,
        href: "/marketplace?vehicle=12-340&vyear=2003",
        cards: [
          part("p1", "Coilovers", { fit: { kind: "seller_stated", car: { year: m3.year, make: m3.make, model: m3.model } } }),
          part("p2", "Front bumper", { fit: { kind: "source_model", car: { year: m3.year, make: m3.make, model: m3.model } } }),
        ],
      },
    ],
    forYourCarsLine: "That's everything for your cars right now",
    followed: {
      cards: [part("p3", "Bucket seats", { shown_because: "You follow Kaito" })],
      run: emptySellerRun<ListingCardData>(),
      hasMore: true,
      cursor: "next",
    },
    makes: { cards: [part("p4", "E46 diff")], names: ["BMW"], hasMore: false, cursor: null },
    newest: { cards: [part("p5", "Roof rack")], hasMore: true, cursor: "next" },
    sellers: [{ id: "s2", username: "felix", display_name: "Felix Brandt", avatar_url: null, meta: "Owns your model · 2 parts for sale" }],
    seen: ["p1", "p2", "p3", "p4", "p5"],
    ...over,
  };
}

const render = async () => renderToStaticMarkup(await HomePage());
/** The markup of the section whose heading is `title`. */
const section = (html: string, title: string) => html.split('<section class="homesec"').find((s) => s.includes(`>${title}</h2>`)) ?? "";
const headings = (html: string) => [...html.matchAll(/<h2[^>]*>([^<]+)<\/h2>/g)].map((m) => m[1]);

describe("Home, as a member sees it (H-7 to H-13)", () => {
  beforeEach(() => {
    state.viewer = { id: "me" };
    state.home = home();
  });

  it("sends a visitor to sign in", async () => {
    state.viewer = null;
    await expect(render()).rejects.toThrow("redirect:/login");
  });

  it("is four sections of parts, in order, with search first and no feed", async () => {
    const html = await render();
    expect(headings(html)).toEqual(["For your cars", "From sellers you follow", "More for your makes", "Newly listed"]);
    expect(html.indexOf('class="homesearch"')).toBeLessThan(html.indexOf("<h1"));
    expect(html).toContain('action="/marketplace"');
    expect(html).not.toMatch(/\/explore|feedcard|\?tab=/);
    for (const title of ["Coilovers", "Front bumper", "Bucket seats", "E46 diff", "Roof rack"]) expect(html).toContain(title);
  });

  it("each card says why it is there, and only a stated fit says Fits (H-9, FT-2)", async () => {
    const html = await render();
    const cars = section(html, "For your cars");
    expect(cars).toContain("Fits your 2003 BMW M3");
    expect(cars).toContain("Same model as yours, check it fits");
    expect(cars.match(/Fits your/g)).toHaveLength(1);
    expect(section(html, "From sellers you follow")).toContain("You follow Kaito");
    expect(section(html, "Newly listed")).not.toMatch(/Fits your|You follow/);
  });

  it("links See all for a car and for newest, and nowhere else (D-10)", async () => {
    const html = await render();
    const cars = section(html, "For your cars");
    expect(cars).toContain('href="/marketplace?vehicle=12-340&amp;vyear=2003"');
    expect(cars).toContain("2003 BMW M3</h3>");
    expect(cars).toContain("That&#x27;s everything for your cars right now");
    expect(section(html, "Newly listed")).toContain('href="/marketplace?sort=newest"');
    for (const title of ["From sellers you follow", "More for your makes"]) {
      expect(section(html, title).split("</h2>")[1]).not.toContain("See all");
    }
  });

  it("shows more in place where there is more, and no button where there is not", async () => {
    const html = await render();
    expect(section(html, "From sellers you follow")).toContain("Show more");
    expect(section(html, "Newly listed")).toContain("Show more");
    expect(section(html, "More for your makes")).not.toContain("Show more");
  });

  it("has the side column: the member's cars with their counts, and sellers to follow (H-12)", async () => {
    const html = await render();
    const cars = html.split('aria-label="Your cars"')[1] ?? "";
    expect(cars).toContain("2003 BMW M3");
    expect(cars).toContain("7 parts listed");
    const sellers = html.split('aria-label="Sellers to follow"')[1] ?? "";
    expect(sellers).toContain("Felix Brandt");
    expect(sellers).toContain("Owns your model · 2 parts for sale");
    expect(sellers).toContain("Follow");
  });

  it("links every category (H-13)", async () => {
    const html = await render();
    expect(CATEGORIES.length).toBeGreaterThan(0);
    for (const category of CATEGORIES) expect(html, category.slug).toContain(`href="/marketplace/${category.slug}"`);
  });

  it("with nothing listed for the member's cars, the line is all that section draws (H-10)", async () => {
    state.home = home({ blocks: [], forYourCarsLine: "Nothing is listed for your cars yet" });
    const html = await render();
    expect(headings(html)).toEqual(["From sellers you follow", "More for your makes", "Newly listed"]);
    expect(html).toContain("Nothing is listed for your cars yet");
  });

  it("a member with no car sees Newly listed and one line that offers add-a-car (H-11)", async () => {
    state.home = home({
      plan: homePlan({ carCount: 0, followCount: 0 }),
      carCount: 0,
      cars: [],
      blocks: [],
      forYourCarsLine: null,
      followed: null,
      makes: null,
      sellers: [],
    });
    const html = await render();
    expect(headings(html)).toEqual(["Newly listed"]);
    expect(html).toContain("What do you drive?");
    expect(html).toMatch(/<a[^>]*href="\/garage"[^>]*>Add your car<\/a>/);
    expect(html).toContain("Roof rack");
    // No side column, and no room left for one.
    expect(html).not.toContain('aria-label="Your cars"');
    expect(html).toContain("deck--main--solo");
  });

  it("a member who follows nobody has no From sellers you follow, and is not told so", async () => {
    state.home = home({ plan: homePlan({ carCount: 1, followCount: 0 }), followed: null });
    const html = await render();
    expect(headings(html)).toEqual(["For your cars", "More for your makes", "Newly listed"]);
    expect(html).not.toMatch(/follow nobody|not following|What do you drive/i);
  });

  it("a section with nothing to show is not drawn", async () => {
    state.home = home({ makes: null, sellers: [] });
    const html = await render();
    expect(headings(html)).toEqual(["For your cars", "From sellers you follow", "Newly listed"]);
    expect(html).not.toContain('aria-label="Sellers to follow"');
  });
});
