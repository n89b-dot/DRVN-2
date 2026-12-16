import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import type { ListingCardData } from "@/components/ui";

// Where Save and Like send a guest back to after signing in: the path each
// button is given. Recorded here rather than drawn, since the sign-in dialog
// that carries it is closed until pressed.
const paths: Record<string, string> = {};
vi.mock("@/features/social/buttons", () => ({
  SaveButton: ({ path }: { path: string }) => ((paths.save = path), null),
  LikeButton: ({ path }: { path: string }) => ((paths.like = path), null),
}));
vi.mock("@/features/commerce/actions", () => ({ addToCart: vi.fn(), buyNow: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }), usePathname: () => "/marketplace" }));

const { PartCard } = await import("./part-card");

const part = {
  id: "p1",
  title: "Akrapovič Slip-On Line titanium exhaust",
  price_cents: 12999,
  condition: "used",
  cover_url: null,
  seller_id: "s1",
  shipping_mode: "flat",
  shipping_cents: 4500,
  seller: { name: "Kaito Nakamura", username: "kaito" },
} as ListingCardData;

describe("the part card's Save and Like (M-14)", () => {
  it("send a guest back to the part's own page, not the wall, so the save or like can finish there", () => {
    renderToStaticMarkup(<PartCard part={part} isLoggedIn={false} path="/marketplace?q=coilovers" />);
    for (const which of ["save", "like"]) {
      expect(paths[which], which).toMatch(/^\/listings\/p1(\?|$)/);
      expect(paths[which], which).not.toMatch(/^\/marketplace/);
    }
    // The wall is kept as the part page's way back.
    expect(decodeURIComponent(paths.save)).toMatch(/from=\/marketplace\?.*q=coilovers/);
  });
});
