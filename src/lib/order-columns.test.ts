import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { ORDER_COLUMN_READERS, ORDER_PARTY_SELECT } from "./order-columns";

// Round 9, finding 7: a seller must not read the buyer's delivery details
// before payment, so members select only the party columns.

const partyColumns = Object.entries(ORDER_COLUMN_READERS)
  .filter(([, reader]) => reader === "parties")
  .map(([column]) => column);

describe("orders columns a party may select (round 9, finding 7)", () => {
  it("the select names every party column and no delivery column", () => {
    const selected = ORDER_PARTY_SELECT.split(", ");
    expect([...selected].sort()).toEqual([...partyColumns].sort());
    for (const column of ["ship_name", "ship_line1", "ship_phone", "accepted_checkout_shipping"]) {
      expect(selected).not.toContain(column);
    }
  });

  it("matches what the database grants members", () => {
    const table = readFileSync("supabase/schema/tables/public.orders.sql", "utf8");
    for (const role of ["anon", "authenticated"]) {
      const grant = table.match(new RegExp(`^grant select \\(([^)]*)\\) on table public\\.orders to ${role};$`, "m"));
      expect(grant, `a column grant to ${role}`).not.toBeNull();
      expect(grant![1].split(", ").sort()).toEqual([...partyColumns].sort());
      expect(table).not.toMatch(new RegExp(`^grant [a-z, ]*\\bselect\\b[a-z, ]* on table public\\.orders to ${role};$`, "m"));
    }
  });
});

/** Every source file under a folder, tests left out. */
function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sources(path);
    return /\.(ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}

/** The top level of a select: what is outside its embeds' parentheses. */
function topLevel(select: string): string {
  let depth = 0;
  let out = "";
  for (const ch of select) {
    if (ch === "(") depth += 1;
    if (depth === 0) out += ch;
    if (ch === ")") depth -= 1;
  }
  return out;
}

// Reads that run as the service role: they may name delivery columns.
const SERVICE_ROLE_READERS = new Set([
  "src/app/(discover)/order-placed/page.tsx",
  "src/app/(product)/offers/[id]/page.tsx",
  "src/features/commerce/fulfillment-actions.ts",
  "src/features/commerce/return-actions.ts",
  "src/lib/admin/queries.ts",
  "src/lib/shipping/apply-tracking.ts",
]);
const deliveryColumns = Object.entries(ORDER_COLUMN_READERS)
  .filter(([, reader]) => reader === "delivery")
  .map(([column]) => column);

describe("the app's reads of orders (round 9, finding 7)", () => {
  it("never select every column, or a delivery column, as a member", () => {
    const wrong: string[] = [];
    for (const file of sources("src")) {
      if (SERVICE_ROLE_READERS.has(file)) continue;
      const text = readFileSync(file, "utf8");
      for (const match of text.matchAll(/from\("orders"\)([^;]{0,600})/g)) {
        const select = match[1].match(/\.select\(\s*[`"]([^`"]*)[`"]/);
        if (!select) continue;
        const top = topLevel(select[1]);
        const columns = top.split(",").map((column) => column.trim().split(":").pop()!.trim());
        if (columns.includes("*") || columns.some((column) => deliveryColumns.includes(column))) {
          wrong.push(`${file}: ${select[1].slice(0, 80)}`);
        }
      }
    }
    expect(wrong).toEqual([]);
  });
});
