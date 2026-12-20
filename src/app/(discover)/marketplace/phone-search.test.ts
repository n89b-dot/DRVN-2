import fs from "node:fs";
import path from "node:path";

import { expect, it } from "vitest";

/** N-2 (round 9, 12): on a phone the Marketplace's own search suggests
 *  parts, sellers and cars, as the bar's does on every other page. */
it("the Marketplace's phone search is the suggesting field (round 9, 12)", () => {
  const src = fs.readFileSync(path.join(process.cwd(), "src/app/(discover)/marketplace/filter-bar.tsx"), "utf8");
  expect(src).not.toMatch(/<SearchField\b/);
  expect(src).toMatch(/<SuggestingSearchField[\s\S]*?endpoint="\/api\/search\/suggest"[\s\S]*?min-\[901px\]:hidden/);
});
