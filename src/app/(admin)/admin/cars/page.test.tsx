import { renderToStaticMarkup } from "react-dom/server";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

/** The console's Cars page: cars the list doesn't have, and what staff can do about each. */

const mocks = vi.hoisted(() => ({ open: vi.fn(), left: vi.fn() }));

vi.mock("server-only", () => ({}));
vi.mock("next/link", () => ({ default: ({ children }: { children: ReactNode }) => <a>{children}</a> }));
vi.mock("@/lib/admin/actions", () => ({ adminResolveUnlistedCar: vi.fn() }));
vi.mock("@/lib/admin/car-list", () => ({
  UNLISTED_CARS_PAGE_SIZE: 25,
  getUnlistedCars: (scope: "open" | "left", opts: unknown) => mocks[scope](opts),
}));
vi.mock("../_components/action-dialog", () => ({ 
  ActionDialog: ({ trigger, confirmNote }: { trigger: string; confirmNote: string }) => (
    <div>
      <button>{trigger}</button>
      <p>{confirmNote}</p>
    </div>
  ),
 }));

const { default: AdminCarsPage } = await import("./page");

const none = { rows: [], total: 0, page: 0, hasMore: false };
const car = { make: "Zastava", model: "Florida In", cars: 1, listings: 2, yearFrom: 1988, yearTo: 1991, firstAt: "2026-12-01T12:00:00Z", near: ["Fiat Florida"], reason: null, leftAt: null };
const render = async (searchParams: Record<string, string> = {}) => {
  const html = renderToStaticMarkup(await AdminCarsPage({ searchParams: Promise.resolve(searchParams) }));
  return html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ");
};

beforeEach(() => {
  mocks.open.mockResolvedValue(none);
  mocks.left.mockResolvedValue(none);
});

describe("cars the list doesn't have", () => {
  it("says what was typed, by how many, and the three things to do", async () => {
    mocks.open.mockResolvedValue({ ...none, rows: [car], total: 1 });
    const text = await render();
    expect(text).toContain("1 to decide, most used first.");
    expect(text).toContain("Zastava Florida In");
    expect(text).toMatch(/1 car · 2 parts · 1988–1991 · first typed/);
    expect(text).toContain("Near it in the list: Fiat Florida");
    for (const action of ["Choose from the list", "Add to the list", "Leave it"]) expect(text).toContain(action);
  });

  it("tells staff not to tie a narrower car to a wider one, which would claim more fit than the seller wrote", async () => {
    mocks.open.mockResolvedValue({ ...none, rows: [{ ...car, make: "Honda", model: "Civic EG hatch" }], total: 1 });
    expect(await render()).toMatch(
      /Choose from the list Only choose the same car under another spelling\. If this one is narrower than anything in the list, add it or leave it instead: every car and part that says “Honda Civic EG hatch”/,
    );
  });

  it("a car left as typed says why, and can still be chosen or added", async () => {
    mocks.left.mockResolvedValue({ ...none, rows: [{ ...car, reason: "A one-off kit", leftAt: "2026-12-02T12:00:00Z" }], total: 1 });
    const text = await render({ view: "left" });
    expect(text).toContain("“A one-off kit”");
    expect(text).toContain("Add to the list");
    expect(text).not.toContain("Leave it ");
  });

  it("never says nothing waits when the cars couldn't be read", async () => {
    mocks.open.mockResolvedValue({ ...none, failed: true });
    const text = await render();
    expect(text).toContain("Couldn't read the cars just now.");
    expect(text).not.toContain("Nothing to decide");
  });

  it("pages the tab that is open, and the other from its start", async () => {
    await render({ view: "left", page: "2" });
    expect(mocks.left).toHaveBeenCalledWith({ page: 2 });
    expect(mocks.open).toHaveBeenCalledWith({ page: 0 });
  });
});
