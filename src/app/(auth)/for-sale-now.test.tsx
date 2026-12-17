import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

/** The sign-in pages' "For sale now" reads its parts with the Marketplace
 *  card's own fields, so a card says how the part is delivered (M-14). */

const mocks = vi.hoisted(() => ({ selected: [] as string[] }));

vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    from: () => {
      const builder: Record<string, unknown> = {};
      for (const method of ["eq", "order", "limit"]) builder[method] = () => builder;
      builder.select = (columns: string) => {
        mocks.selected.push(columns);
        return builder;
      };
      builder.then = (resolve: (value: unknown) => unknown) => resolve({ data: [], error: null });
      return builder;
    },
  }),
}));
vi.mock("@/lib/marketplace/query", () => ({
  CARD_COLUMNS: "id, title, shipping_mode, allows_collection",
  hydrateListingCards: vi.fn(async () => []),
}));
vi.mock("@/lib/monitoring", () => ({ reportError: vi.fn() }));

const { ForSaleNow } = await import("./for-sale-now");

describe("For sale now, beside the sign-in form", () => {
  it("reads the Marketplace card's fields", async () => {
    renderToStaticMarkup((await ForSaleNow()) ?? <></>);
    expect(mocks.selected).toEqual(["id, title, shipping_mode, allows_collection"]);
  });
});
