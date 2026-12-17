import { readFileSync } from "node:fs";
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
