import { renderToStaticMarkup } from "react-dom/server";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

/**
 * Round 9, finding 9: a profile that didn't load is never opened for
 * editing; the page says so, with Try again.
 */

vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: ReactNode }) => <a href={href}>{children}</a>,
}));
vi.mock("@/lib/supabase/page-context", () => ({
  getViewer: async () => ({ id: "owner" }),
  getPageClient: async () => ({
    from: () => {
      const builder: Record<string, unknown> = {};
      for (const method of ["select", "eq"]) builder[method] = () => builder;
      builder.single = async () => ({ data: null, error: { message: "timeout" } });
      builder.then = (resolve: (v: unknown) => unknown) => Promise.resolve({ data: [], error: null }).then(resolve);
      return builder;
    },
  }),
}));
vi.mock("@/lib/profile-data", () => ({ loadProfileView: async () => ({ vehicles: [] }) }));
vi.mock("@/features/store/store-panel", () => ({
  forSaleCount: async () => 0,
  StoreFirstParts: () => null,
  StorePanel: () => null,
}));
vi.mock("./profile-editor", () => ({ ProfileEditor: () => <button>Edit profile</button> }));

const { default: ProfilePage } = await import("./page");

describe("Profile (round 9, finding 9)", () => {
  it("says a failed read, with Try again, and offers no editor over it", async () => {
    const html = renderToStaticMarkup(await ProfilePage({ searchParams: Promise.resolve({}) }));
    expect(html).toContain("Your profile didn&#x27;t load");
    expect(html).toMatch(/<a[^>]*href="\/profile"[^>]*>Try again<\/a>/);
    expect(html).not.toContain("Edit profile");
  });
});
