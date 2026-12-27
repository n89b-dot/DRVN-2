import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import type { ListingCardData } from "@/components/ui";

/**
 * C1 (Neil, 26 December 2026): on Saved, the bookmark of a saved part that
 * has gone stays once it is emptied, so a second tap takes it back. Anywhere
 * else it only removes, and is gone once the save is (review finding 21).
 * What the card asks of its Save button is read here; what that button then
 * does is its own test (features/social/resume-like.test.tsx).
 */
vi.mock("@/features/commerce/actions", () => ({ addToCart: vi.fn(), buyNow: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }), usePathname: () => "/saved" }));
vi.mock("@/features/social/buttons", () => ({
  LikeButton: () => null,
  SaveButton: ({ removeOnly, path, initialSaved }: { removeOnly?: boolean; path: string; initialSaved: boolean }) => (
    <i data-save="" data-remove-only={String(Boolean(removeOnly))} data-path={path} data-saved={String(initialSaved)} />
  ),
}));

const { PartCard } = await import("./part-card");

const part = {
  id: "p1",
  title: "KW Variant 2 coilovers",
  price_cents: 89900,
  condition: "used",
  cover_url: null,
  seller_id: "s1",
  shipping_mode: "flat",
  shipping_cents: 4500,
  seller: { name: "Kaito Nakamura", username: "kaito" },
  viewer_saved: true,
} as ListingCardData;

const draw = (extra: Partial<ListingCardData>, path?: string) =>
  renderToStaticMarkup(<PartCard part={{ ...part, ...extra }} isLoggedIn viewerId="me" path={path} />);

describe("a saved part that has gone, on Saved and elsewhere (C1)", () => {
  it("on Saved its bookmark is a plain toggle: it stays once emptied and saves again", () => {
    for (const flag of ["sold", "reserved"] as const) {
      const html = draw({ status_flag: flag }, "/saved");
      expect(html).toContain('data-remove-only="false"');
      expect(html).toContain('data-path="/saved"');
      expect(html).toContain('data-saved="true"');
    }
  });

  it("a part taken off sale only removes, on Saved too: the database refuses a save of it", () => {
    for (const flag of ["archived", "paused", "draft", "removed"]) {
      expect(draw({ status_flag: flag }, "/saved"), flag).toContain('data-remove-only="true"');
    }
  });

  it("anywhere else it only removes", () => {
    for (const path of [undefined, "/marketplace", "/home"]) {
      expect(draw({ status_flag: "sold" }, path)).toContain('data-remove-only="true"');
    }
  });

  it("a part still for sale is a plain toggle everywhere", () => {
    expect(draw({}, "/saved")).toContain('data-remove-only="false"');
    expect(draw({}, "/marketplace")).toContain('data-remove-only="false"');
  });

  it("a gone part that is not saved gets no bookmark, on Saved or off it", () => {
    expect(draw({ status_flag: "sold", viewer_saved: false }, "/saved")).not.toContain("data-save");
    expect(draw({ status_flag: "sold", viewer_saved: false })).not.toContain("data-save");
  });
});
