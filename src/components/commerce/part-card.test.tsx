import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import type { ListingCardData } from "@/components/ui";

// The card's controls call server actions; drawing it calls none.
vi.mock("@/features/commerce/actions", () => ({ addToCart: vi.fn(), buyNow: vi.fn() }));
vi.mock("@/features/social/actions", () => ({ toggleLike: vi.fn(), toggleSave: vi.fn(), toggleFollow: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }), usePathname: () => "/marketplace" }));

const { PartCard } = await import("./part-card");

const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();

const part: ListingCardData = {
  id: "p1",
  title: "Akrapovič Slip-On Line titanium exhaust",
  price_cents: 12999,
  condition: "used",
  cover_url: null,
  seller_id: "s1",
  shipping_mode: "flat",
  shipping_cents: 4500,
  seller: { name: "Kaito Nakamura", username: "kaito" },
  fit: { kind: "seller_stated", car: { year: 2019, make: "Volkswagen", model: "Golf R" } },
} as ListingCardData;

const draw = (extra: Partial<ListingCardData> = {}, props: Partial<Parameters<typeof PartCard>[0]> = {}) =>
  renderToStaticMarkup(<PartCard part={{ ...part, ...extra }} isLoggedIn viewerId="me" {...props} />);

describe("the part card (M-14)", () => {
  it("draws a part you have liked and saved as liked and saved", () => {
    const html = draw({ viewer_liked: true, viewer_saved: true });
    expect(html).toMatch(/aria-pressed="true"[^>]*aria-label="Like Akrapovič/);
    expect(html).toMatch(/class="savebtn[^"]*is-on/);
    const plain = draw();
    expect(plain).toMatch(/aria-pressed="false"[^>]*aria-label="Like Akrapovič/);
  });

  it("with no seller, the heart leads the card's foot, with no empty space before it", () => {
    const foot = draw({ seller: null }).match(/<div class="partcard__foot">([\s\S]*?)<\/div>\s*<\/div>\s*<\/article>/)?.[1] ?? "";
    expect(foot).toMatch(/^<button[^>]*class="likebtn/);
    const withSeller = draw().match(/<div class="partcard__foot">([\s\S]*)/)?.[1] ?? "";
    expect(withSeller).toMatch(/^<a[^>]*class="partcard__seller"/);
  });

  it("says the price with the condition beside it, then the shipping, then the fit", () => {
    const t = text(draw());
    expect(t).toMatch(/\$129\.99 Used \$45 shipping .*Fits your 2019 Volkswagen Golf R/);
    expect(t).not.toContain("+ $45");
  });

  it("a sold part says Sold, with no shipping and no cart", () => {
    const html = draw({ status_flag: "sold" });
    expect(text(html)).toMatch(/\$129\.99 Sold/);
    expect(text(html)).not.toContain("shipping");
    expect(html).not.toContain("Add to cart");
  });

  it("a part that has gone says so in the price row and loses Like and Save, in both forms (round 9, 3)", () => {
    for (const form of ["home", "marketplace"] as const) {
      for (const [flag, word] of [["sold", "Sold"], ["reserved", "On hold"], ["unavailable", "Not for sale"]] as const) {
        const html = draw({ status_flag: flag }, { form });
        const row = html.match(form === "home" ? /class="partcard__priceline">([\s\S]*?)<\/div>/ : /class="partcard__priceline">([\s\S]*?)<\/p>/)?.[1] ?? "";
        expect(text(row), `${form}, ${flag}`).toBe(`$129.99 ${word}`);
        expect(html, `${form}, ${flag}`).not.toMatch(/aria-label="(Save|Like|Add to cart)/);
        // It stays where it was: the card and its link are still there.
        expect(html).toContain('data-part="p1"');
      }
      expect(draw({}, { form })).toMatch(/aria-label="Like Akrapovič/);
    }
  });

  it("your own part offers Edit, and no Save, cart or Like", () => {
    const html = draw({}, { viewerId: "s1" });
    expect(html).toContain('aria-label="Edit Akrapovič');
    expect(html).not.toMatch(/aria-label="(Save|Like|Add to cart)/);
  });

  it("your own part says nothing about fit, even when it came off your own car", () => {
    const html = draw({ fit: { kind: "source_model", car: { year: 2003, make: "BMW", model: "M3" } } }, { viewerId: "s1" });
    expect(text(html)).not.toMatch(/Same model|Fits/);
    expect(text(draw({ fit: { kind: "source_model", car: { year: 2003, make: "BMW", model: "M3" } } }))).toContain("Same model as yours, check it fits");
  });

  it("a part with no photo shows the no-photo mark", () => {
    expect(draw()).toContain("plate-undrawn");
  });

  it("claims no fit without evidence (FT-4)", () => {
    expect(text(draw({ fit: null }))).not.toMatch(/Fits|Same model|year/);
  });

  it("Home's form: Save on the photo, the price with Like, then why it is there", () => {
    const html = renderToStaticMarkup(<PartCard form="home" part={{ ...part, fit: null, shown_because: "You follow Kaito" }} isLoggedIn viewerId="me" />);
    expect(html).not.toContain("Add to cart");
    expect(html.indexOf("partcard__onphoto")).toBeLessThan(html.indexOf("partcard__price"));
    expect(text(html)).toMatch(/\$129\.99 .*Akrapovič.*You follow Kaito/);
  });

  it("Home's form: with nothing to say about fit, the car the part came off", () => {
    const off = { ...part, fit: null, shown_because: null, source_car_name: "2007 Audi RS4" };
    expect(text(renderToStaticMarkup(<PartCard form="home" part={off} isLoggedIn viewerId="me" />))).toMatch(/Off a 2007 Audi RS4/);
    expect(text(renderToStaticMarkup(<PartCard form="home" part={{ ...off, source_car_name: null }} isLoggedIn viewerId="me" />))).not.toMatch(/Off a/);
  });

  it("a part that couldn't be checked shows no price, Like, Save or cart until it is (round 9, 13)", () => {
    for (const form of ["marketplace", "home"] as const) {
      const html = draw({}, { form, viewerId: "someone-else", unchecked: true });
      expect(text(html)).not.toContain("$129.99");
      expect(text(html)).toMatch(/Couldn(&#x27;|')t check/);
      expect(html).not.toContain("likebtn");
      expect(html).not.toContain("savebtn");
      expect(html).not.toContain("Add to cart");
    }
  });

  it("a line being read again keeps its room, the same words unseen and unread, so nothing below moves (night review, 7)", () => {
    const held = draw({ source_car_name: "2003 BMW M3" }, { form: "home", carNamed: true, holdLine: true });
    const shown = draw({ source_car_name: "2003 BMW M3" }, { form: "home", carNamed: true });
    expect(held).toMatch(/class="fitline is-stated is-held" aria-hidden="true"/);
    // The same line, so the same height, whatever it wraps to.
    expect(text(held)).toBe(text(shown));
    // A part with no line holds no room.
    expect(draw({ fit: null }, { form: "home", holdLine: true })).not.toContain("fitline");
  });

  it("a part not yet checked again says nothing about fit, what it came off or why it is shown (night review, 7)", () => {
    const html = text(draw({ source_car_name: "2003 BMW M3", shown_because: "You follow Kaito" }, { form: "home", viewerId: "someone-else", unchecked: true }));
    expect(html).not.toMatch(/Fits|Off a|You follow/);
  });

  it("where the page names the car, a stated fit says Fits and what the part came off, not the car again", () => {
    const named = text(draw({ source_car_name: "2003 BMW M3" }, { form: "home", carNamed: true }));
    expect(named).toContain("Fits · Off a 2003 BMW M3");
    expect(named).not.toContain("Fits your");
    expect(text(draw({ source_car_name: "2003 BMW M3" }, { form: "home" }))).toContain("Fits your 2019 Volkswagen Golf R");
  });

  describe("review finding 21: a save on a part that has gone can still be removed", () => {
    it("sold and reserved saved cards offer only Unsave, in both forms", () => {
      for (const form of ["marketplace", "home"] as const) {
        for (const flag of ["sold", "reserved"] as const) {
          const html = draw({ status_flag: flag, viewer_saved: true }, { form });
          expect(html).toContain('aria-label="Unsave Akrapovič Slip-On Line titanium exhaust"');
          expect(html).not.toContain('aria-label="Save Akrapovič');
          expect(html).not.toMatch(/aria-label="Like /);
          expect(html).not.toMatch(/Add .* to cart|aria-label="Add/);
        }
      }
    });

    it("unsaved sold and reserved cards offer no Save", () => {
      for (const flag of ["sold", "reserved"] as const) {
        const html = draw({ status_flag: flag, viewer_saved: false });
        expect(html).not.toContain("savebtn");
      }
    });

    it("owner, inert, unchecked and signed-out cards stay without it", () => {
      const gone = { status_flag: "sold", viewer_saved: true } as const;
      expect(draw({ ...gone, seller_id: "me" })).not.toContain("savebtn");
      expect(draw(gone, { inert: true })).not.toContain("savebtn");
      expect(draw(gone, { unchecked: true, viewerId: "someone-else" })).not.toContain("savebtn");
      expect(draw(gone, { isLoggedIn: false })).not.toContain("savebtn");
    });
  });
});
