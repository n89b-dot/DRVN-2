import { readFileSync } from "node:fs";
import { join } from "node:path";

import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  clients: [] as unknown[],
  calls: [] as { name: string; limit: number | null }[],
  answer: { data: [] as unknown[] | null, error: null as unknown },
  throws: false,
}));
vi.mock("@/lib/supabase/public", () => ({
  createPublicClient: (options: unknown) => {
    state.clients.push(options);
    return {
      rpc: (name: string) => {
        if (state.throws) throw new Error("no database");
        const call = { name, limit: null as number | null };
        state.calls.push(call);
        const result = Promise.resolve(state.answer);
        return Object.assign(result, {
          limit: (n: number) => {
            call.limit = n;
            return result;
          },
        });
      },
    };
  },
}));

const { LIVE_BRANDS_MAX, liveBrandNames, liveBrands } = await import("./live-brands");

beforeEach(() => {
  state.clients = [];
  state.calls = [];
  state.answer = { data: [], error: null };
  state.throws = false;
});

describe("the brands with parts for sale, read one way for every brand field", () => {
  it("is one bounded read through the one-minute shared copy, most parts first", async () => {
    state.answer = { data: [{ brand: "Öhlins", total: "14" }, { brand: "KW", total: 9 }], error: null };
    expect(await liveBrands()).toEqual([{ brand: "Öhlins", total: 14 }, { brand: "KW", total: 9 }]);
    expect(state.clients).toEqual([{ maxAge: 60, kinds: ["listings"] }]);
    expect(state.calls).toEqual([{ name: "marketplace_brand_counts", limit: LIVE_BRANDS_MAX }]);
    expect(LIVE_BRANDS_MAX).toBe(1000);
    expect(await liveBrandNames()).toEqual(["Öhlins", "KW"]);
  });

  it("an unreadable list is an empty one, never an error on the page or the save", async () => {
    state.answer = { data: null, error: { message: "boom" } };
    expect(await liveBrands()).toEqual([]);
    state.throws = true;
    expect(await liveBrands()).toEqual([]);
  });

  it("every place that names a brand loads it from here", () => {
    const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");
    const callers = [
      "src/features/marketplace/page-content.tsx",
      "src/app/(product)/sell/page.tsx",
      "src/app/(product)/listings/[id]/edit/page.tsx",
      "src/app/(product)/garage/page.tsx",
      "src/app/(product)/garage/[id]/edit/page.tsx",
      "src/app/(product)/sell/actions.ts",
    ];
    for (const file of callers) {
      const source = read(file);
      expect(source, file).toContain('from "@/lib/marketplace/live-brands"');
      // No second copy of the read.
      expect(source, file).not.toContain("marketplace_brand_counts");
    }
    // The Marketplace asks for a typed brand in its stored spelling before it reads parts.
    const page = read("src/features/marketplace/page-content.tsx");
    expect(page.indexOf("brandForFilter(filters.brand")).toBeGreaterThan(0);
    expect(page.indexOf("brandForFilter(filters.brand")).toBeLessThan(page.indexOf("readList(supabase, filters"));
  });
});
