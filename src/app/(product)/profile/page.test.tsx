import { renderToStaticMarkup } from "react-dom/server";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Round 9, finding 9: a profile that didn't load is never opened for
 * editing; the page says so, with Try again. Finding 20: an owner whose
 * cars are all private still has the grey car block on their own page.
 */

const state = vi.hoisted(() => ({
  profile: null as Record<string, unknown> | null,
  publicCars: [] as unknown[],
  vehicles: [] as unknown[],
}));

vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: ReactNode }) => <a href={href}>{children}</a>,
}));
vi.mock("@/lib/supabase/page-context", () => ({
  getViewer: async () => ({ id: "owner" }),
  getPageClient: async () => ({
    from: (table: string) => {
      const builder: Record<string, unknown> = {};
      for (const method of ["select", "eq"]) builder[method] = () => builder;
      builder.single = async () => (state.profile ? { data: state.profile, error: null } : { data: null, error: { message: "timeout" } });
      builder.then = (resolve: (v: unknown) => unknown) =>
        Promise.resolve({ data: table === "cars" ? state.publicCars : [], error: null }).then(resolve);
      return builder;
    },
  }),
}));
vi.mock("@/lib/profile-data", () => ({ loadProfileView: async () => ({ vehicles: state.vehicles }) }));
vi.mock("@/features/store/store-panel", () => ({
  forSaleCount: async () => 0,
  StoreFirstParts: () => null,
  StorePanel: () => null,
}));
vi.mock("@/components/profile/profile-body", () => ({ ProfileBody: () => null }));
vi.mock("@/components/profile/helpers", () => ({
  firstName: () => "Kaito",
  headerLinks: () => [],
  memberSince: () => null,
  profileFacts: () => [],
}));
vi.mock("./profile-editor", () => ({ ProfileEditor: () => <button>Edit profile</button> }));

const { default: ProfilePage } = await import("./page");

beforeEach(() => {
  state.profile = null;
  state.publicCars = [];
  state.vehicles = [];
});

describe("Profile (round 9)", () => {
  it("says a failed read, with Try again, and offers no editor over it (finding 9)", async () => {
    const html = renderToStaticMarkup(await ProfilePage({ searchParams: Promise.resolve({}) }));
    expect(html).toContain("Your profile didn&#x27;t load");
    expect(html).toMatch(/<a[^>]*href="\/profile"[^>]*>Try again<\/a>/);
    expect(html).not.toContain("Edit profile");
  });

  it("an owner whose only car is private keeps the grey car block, with no photo (finding 20)", async () => {
    state.profile = { id: "owner", username: "kaito", display_name: "Kaito", updated_at: "2026-12-17T10:00:00Z", profile_type: "member", main_car_id: null };
    state.vehicles = [{ id: "c1", is_public: false }];
    const html = renderToStaticMarkup(await ProfilePage({ searchParams: Promise.resolve({}) }));
    expect(html).toContain('data-testid="profile-photo"');
    expect(html).not.toContain("profintro--nophoto");
  });

  it("an owner with no car at all has no box", async () => {
    state.profile = { id: "owner", username: "kaito", display_name: "Kaito", updated_at: "2026-12-17T10:00:00Z", profile_type: "member", main_car_id: null };
    const html = renderToStaticMarkup(await ProfilePage({ searchParams: Promise.resolve({}) }));
    expect(html).not.toContain('data-testid="profile-photo"');
  });
});
