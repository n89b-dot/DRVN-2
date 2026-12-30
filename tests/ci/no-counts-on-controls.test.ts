import fs from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

/**
 * The owner's ruling (round 9, 23): no number on Filters, Offers or All cars.
 * The controls keep stable names; a count that matters is said beside them.
 */
const read = (file: string) => fs.readFileSync(path.join(process.cwd(), file), "utf8");

describe("no counts on controls (round 9, 23)", () => {
  it("the Marketplace's Filters button is only ever called Filters", () => {
    const src = read("src/features/marketplace/shop-controls.tsx");
    expect(src).toContain('name="Filters"');
    expect(src).not.toMatch(/<FilterCount/);
    expect(src).not.toMatch(/Filters, \$\{/);
  });

  it("the seller's Offers button on their own part is only ever called Offers", () => {
    const src = read("src/app/(discover)/listings/[id]/page.tsx");
    expect(src).not.toMatch(/`Offers \(\$\{/);
  });

  it("the profile's link to every car carries no number", () => {
    const src = read("src/components/profile/profile-body.tsx");
    expect(src).not.toMatch(/All \{[^}]+\} cars/);
  });
});
