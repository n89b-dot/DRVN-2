import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { beforeEach, describe, expect, it, vi } from "vitest";

const { getClaims, loadHomeSectionPage } = vi.hoisted(() => ({ getClaims: vi.fn(), loadHomeSectionPage: vi.fn() }));

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ auth: { getClaims } }),
}));
vi.mock("@/lib/home/reads", () => ({ loadHomeSectionPage }));

import { loadMoreHomeParts } from "./actions";

const DIR = __dirname;
const source = (file: string) => readFileSync(join(DIR, file), "utf8");
const page = source("page.tsx");

describe("Home is a page of parts (H-7, H-8)", () => {
  it("has no feed, no tabs and no post box left in its folder", () => {
    const files = readdirSync(DIR);
    for (const gone of ["tabs.ts", "fold.ts", "feed-more.tsx"]) expect(files).not.toContain(gone);
    for (const file of files.filter((name) => /\.tsx?$/.test(name) && !name.includes(".test."))) {
      const text = source(file);
      expect(text, file).not.toMatch(/from "@\/lib\/(feed|feed-merge|activity|explore)/);
      expect(text, file).not.toMatch(/feed-list|masonry-feed|FeedList/);
      expect(text, file).not.toMatch(/href="\/explore/);
    }
    expect(page).not.toMatch(/searchParams|\?tab=/);
  });

  it("draws its sections in the PRD's order", () => {
    const at = ["For your cars", "From sellers you follow", "More for your makes", "Newly listed"].map((title) => page.indexOf(`>${title}</h2>`));
    expect(at.every((index) => index > 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
  });

  it("links See all only where the Marketplace has the filter: one car, and newest (D-10)", () => {
    expect(page.match(/^\s*See all\s*$/gm)).toHaveLength(2);
    expect(page).toContain("href={block.href}");
    expect(page).toContain("href={NEWEST_HREF}");
    // The other two show more in place, and so does Newly listed (H-8).
    for (const section of ["followed", "makes", "newest"]) expect(page).toContain(`section="${section}"`);
  });

  it("puts a search form first, for the widths where the top bar has no field (N-2)", () => {
    const form = page.indexOf('<form action="/marketplace" role="search" data-parts-search className="homesearch">');
    expect(form).toBeGreaterThan(0);
    expect(form).toBeLessThan(page.indexOf("<PageHead"));
    expect(page).toContain('<SuggestingSearchField label="Search parts" placeholder="Search parts" endpoint="/api/search/suggest" />');
    const css = readFileSync(join(process.cwd(), "src/app/styles/12-overrides.css"), "utf8");
    expect(css).toMatch(/@media \(min-width: 901px\) \{\s*\.homesearch \{ display: none; \}/);
  });

  it("keeps Needs you and seller figures off Home (H-6)", () => {
    expect(page).not.toMatch(/Needs you|MetricCard|\/selling/);
  });
});

describe("Home's Show more (H-8, B-1)", () => {
  beforeEach(() => {
    getClaims.mockReset();
    loadHomeSectionPage.mockReset();
  });

  it("refuses a section Home does not have, before anything is read", async () => {
    // @ts-expect-error a caller can send any string
    expect(await loadMoreHomeParts("everything", null)).toEqual({ ok: false });
    expect(getClaims).not.toHaveBeenCalled();
    expect(loadHomeSectionPage).not.toHaveBeenCalled();
  });

  it("gives a signed-out caller nothing", async () => {
    getClaims.mockResolvedValue({ data: null });
    expect(await loadMoreHomeParts("newest", null)).toEqual({ ok: true, cards: [], hasMore: false, cursor: null });
    expect(loadHomeSectionPage).not.toHaveBeenCalled();
  });

  it("reads the page for the member in the session, never one named by the caller", async () => {
    getClaims.mockResolvedValue({ data: { claims: { sub: "member-1" } } });
    loadHomeSectionPage.mockResolvedValue({ cards: [{ id: "p1" }], hasMore: true, cursor: "next" });
    expect(await loadMoreHomeParts("followed", "here")).toEqual({ ok: true, cards: [{ id: "p1" }], hasMore: true, cursor: "next" });
    expect(loadHomeSectionPage).toHaveBeenCalledWith(expect.anything(), "member-1", "followed", "here");
  });

  it("reads from the top when the position is not one", async () => {
    getClaims.mockResolvedValue({ data: { claims: { sub: "member-1" } } });
    loadHomeSectionPage.mockResolvedValue({ cards: [], hasMore: false, cursor: null });
    // @ts-expect-error a caller can send anything
    await loadMoreHomeParts("makes", { not: "a position" });
    await loadMoreHomeParts("makes", "x".repeat(500));
    expect(loadHomeSectionPage).toHaveBeenNthCalledWith(1, expect.anything(), "member-1", "makes", null);
    expect(loadHomeSectionPage).toHaveBeenNthCalledWith(2, expect.anything(), "member-1", "makes", null);
  });

  it("says it failed, so the button can be pressed again", async () => {
    getClaims.mockResolvedValue({ data: { claims: { sub: "member-1" } } });
    loadHomeSectionPage.mockRejectedValue(new Error("Could not load more parts"));
    expect(await loadMoreHomeParts("newest", null)).toEqual({ ok: false });
  });
});
