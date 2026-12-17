import { renderToStaticMarkup } from "react-dom/server";
import type { ReactNode } from "react";
import { beforeEach, expect, it, vi } from "vitest";

/**
 * The Pickup Pass scan page (Codex fix-check of #108): a disputed collection
 * never handed over offers the handoff, as pickup_redeem allows; never while
 * a bank chargeback is unresolved; a handoff already recorded in the case
 * reads as done.
 */

const mocks = vi.hoisted(() => ({
  order: null as Record<string, unknown> | null,
  journal: [] as { state: string }[],
  items: { data: null, error: null } as { data: Record<string, unknown>[] | null; error: { message: string } | null },
}));

vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("not found");
  },
  redirect: () => {
    throw new Error("redirect");
  },
}));
vi.mock("next/link", () => ({ default: ({ href, children }: { href: string; children: ReactNode }) => <a href={href}>{children}</a> }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: "seller" } } }) },
    from: (table: string) => {
      const list =
        table === "order_items"
          ? mocks.items
          : table === "listing_images"
            ? { data: [{ listing_id: "l-2", url: "https://photos.test/wheels.jpg", position: 0 }], error: null }
            : { data: [], error: null };
      const chain: Record<string, unknown> = {};
      for (const step of ["select", "eq", "in", "order", "limit"]) chain[step] = () => chain;
      chain.maybeSingle = async () => ({ data: table === "orders" ? mocks.order : null, error: null });
      chain.then = (ok: (v: unknown) => unknown, no?: (e: unknown) => unknown) => Promise.resolve(list).then(ok, no);
      return chain;
    },
  }),
}));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    from: () => ({ select: () => ({ contains: async () => ({ data: mocks.journal, error: null }) }) }),
  }),
}));
vi.mock("../pickup-controls", () => ({ RedeemPickupForm: () => <form data-form="redeem" /> }));

const { default: PickupRedeemPage } = await import("./page");

const render = async () =>
  renderToStaticMarkup(
    await PickupRedeemPage({ params: Promise.resolve({ id: "order-1" }), searchParams: Promise.resolve({ token: "tok" }) })
  );

const base = { id: "order-1", seller_id: "seller", is_collection: true, pickup_ready_at: "2026-11-07T10:00:00Z" };

const brembo = { id: "i-1", title: "Brembo GT kit", price_cents: 14000, listing_id: null };
const wheels = { id: "i-2", title: "BBS CH-R 19in wheels", price_cents: 180000, listing_id: "l-2" };

beforeEach(() => {
  mocks.journal = [];
  mocks.items = { data: [brembo], error: null };
});

it("offers the handoff for a paid collection, with the part and the code as the other way in (7.1e)", async () => {
  mocks.order = { ...base, status: "paid", pre_dispute_status: null };
  const html = await render();
  expect(html).toContain('data-form="redeem"');
  expect(html).toContain("Brembo GT kit");
  expect(html).toContain("Or type the buyer&#x27;s code");
  expect(html.match(/data-form="redeem"/g)).toHaveLength(2);
});

it("offers the handoff for a disputed collection never handed over, and says the case stays open", async () => {
  mocks.order = { ...base, status: "disputed", pre_dispute_status: "paid" };
  const html = await render();
  expect(html).toContain('data-form="redeem"');
  expect(html).toContain("stays open");
});

it("withholds it while a bank chargeback is unresolved", async () => {
  mocks.order = { ...base, status: "disputed", pre_dispute_status: "paid" };
  mocks.journal = [{ state: "open" }];
  const html = await render();
  expect(html).not.toContain('data-form="redeem"');
  expect(html).toContain("isn&#x27;t waiting for a pickup handoff");
});

it("reads a handoff already recorded in the case as done", async () => {
  mocks.order = { ...base, status: "disputed", pre_dispute_status: "delivered" };
  const html = await render();
  expect(html).not.toContain('data-form="redeem"');
  expect(html).toContain("already confirmed");
});

it("lists every part of a two-part pickup, each with its photo and price, so all of them are handed over (7.1e)", async () => {
  mocks.order = { ...base, status: "paid", pre_dispute_status: null };
  mocks.items = { data: [brembo, wheels], error: null };
  const html = await render();
  expect(html).toContain("Brembo GT kit");
  expect(html).toContain("BBS CH-R 19in wheels");
  expect(html).toContain("$140");
  expect(html).toContain("$1,800");
  expect(html).toContain(encodeURIComponent("https://photos.test/wheels.jpg"));
  expect(html).toContain('aria-label="The 2 parts"');
  expect(html.match(/Collection in person/g)).toHaveLength(2);
});

it("says the parts couldn't be loaded, with the order linked, rather than leaving them out (7.1e)", async () => {
  mocks.order = { ...base, status: "paid", pre_dispute_status: null };
  mocks.items = { data: null, error: { message: "read failed" } };
  const html = await render();
  expect(html).toContain("couldn&#x27;t be loaded");
  expect(html).toContain('href="/orders/order-1"');
  expect(html).not.toContain("Collection in person");
});
