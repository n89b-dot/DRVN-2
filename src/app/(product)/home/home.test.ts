import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { beforeEach, describe, expect, it, vi } from "vitest";

const { getClaims, readWallPage } = vi.hoisted(() => ({ getClaims: vi.fn(), readWallPage: vi.fn() }));

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ auth: { getClaims } }),
}));
vi.mock("@/lib/home/reads", () => ({ readWallPage }));

import { loadMoreWall } from "./actions";

const DIR = __dirname;
const source = (file: string) => readFileSync(join(DIR, file), "utf8");

describe("Home is one wall of parts (H-15, H-16)", () => {
  it("has no feed, no tabs, no post box and none of the old sections left in its folder", () => {
    const files = readdirSync(DIR);
    for (const gone of ["tabs.ts", "fold.ts", "feed-more.tsx", "greeting.tsx", "more-parts.tsx", "parts-grid.tsx"]) expect(files).not.toContain(gone);
    for (const file of files.filter((name) => /\.tsx?$/.test(name) && !name.includes(".test."))) {
      const text = source(file);
      expect(text, file).not.toMatch(/from "@\/lib\/(feed|feed-merge|activity|explore)/);
      expect(text, file).not.toMatch(/feed-list|masonry-feed|FeedList/);
      expect(text, file).not.toMatch(/href="\/explore/);
      expect(text, file).not.toMatch(/homesec|deck--main|homecats|homesearch|peoplerows|pagehead--home/);
    }
  });

  it("keeps Needs you and seller figures off Home (H-6)", () => {
    expect(source("page.tsx")).not.toMatch(/Needs you|MetricCard|\/selling/);
  });

  it("changes what is chosen through the address, with the history rule, keeping the scroll (H-18)", () => {
    const wall = source("wall.tsx");
    expect(wall).toMatch(/historyMode\(committed\.current, next\)/);
    expect(wall).toMatch(/router\.push\(href, \{ scroll: false \}\)/);
    expect(wall).toMatch(/router\.replace\(href, \{ scroll: false \}\)/);
    expect(wall).toMatch(/startTransition/);
  });
});

const WALL = "a".repeat(64);

describe("The wall's next page (H-16)", () => {
  beforeEach(() => {
    getClaims.mockReset();
    readWallPage.mockReset();
  });

  it("gives a signed-out caller nothing", async () => {
    getClaims.mockResolvedValue({ data: null });
    expect(await loadMoreWall({}, "here", WALL)).toEqual({ ok: true, cards: [], cursor: null, incomplete: false });
    expect(readWallPage).not.toHaveBeenCalled();
  });

  it("reads the page for the member in the session, never one named by the caller", async () => {
    getClaims.mockResolvedValue({ data: { claims: { sub: "member-1" } } });
    readWallPage.mockResolvedValue({ cards: [{ id: "p1" }], cursor: "next", incomplete: false });
    expect(await loadMoreWall({ whose: "following" }, "here", WALL)).toEqual({ ok: true, cards: [{ id: "p1" }], cursor: "next", incomplete: false });
    expect(readWallPage).toHaveBeenCalledWith(expect.anything(), "member-1", expect.any(Function), "here", WALL);
  });

  it("checks what is chosen against the member's own cars and the catalogue", async () => {
    getClaims.mockResolvedValue({ data: { claims: { sub: "member-1" } } });
    readWallPage.mockResolvedValue({ cards: [], cursor: null, incomplete: false });
    await loadMoreWall({ whose: "car:not-mine", cat: "boats", sub: "x".repeat(500) }, "here", WALL);
    const readState = readWallPage.mock.calls[0][2] as (cars: { slug: string }[]) => unknown;
    expect(readState([{ slug: "mine" }])).toEqual({ whose: "all", cat: null, sub: null });
  });

  it("refuses what is not a position or a state, before anything is read", async () => {
    // @ts-expect-error a caller can send anything
    expect(await loadMoreWall({}, { not: "a position" }, WALL)).toEqual({ ok: false });
    // @ts-expect-error a caller can send anything
    expect(await loadMoreWall(null, "here", WALL)).toEqual({ ok: false });
    expect(getClaims).not.toHaveBeenCalled();
  });

  it("refuses a wall identity that is not one, before anything is read (night review, 6)", async () => {
    for (const identity of ["", "A".repeat(64), "a".repeat(63), "g".repeat(64)]) expect(await loadMoreWall({}, "here", identity)).toEqual({ ok: false });
    // @ts-expect-error a caller can send anything
    expect(await loadMoreWall({}, "here", 7)).toEqual({ ok: false });
    expect(getClaims).not.toHaveBeenCalled();
  });

  it("says the wall is to be drawn again when it is no longer the member's (night review, 6)", async () => {
    getClaims.mockResolvedValue({ data: { claims: { sub: "member-1" } } });
    readWallPage.mockResolvedValue({ reset: true });
    expect(await loadMoreWall({ whose: "car:m3" }, "here", WALL)).toEqual({ ok: true, reset: true });
  });

  it("says it failed, so the wall can offer to try again", async () => {
    getClaims.mockResolvedValue({ data: { claims: { sub: "member-1" } } });
    readWallPage.mockRejectedValue(new Error("Could not load more parts"));
    expect(await loadMoreWall({}, "here", WALL)).toEqual({ ok: false });
  });
});
