import fs from "node:fs";
import path from "node:path";

import { expect, it } from "vitest";

/** 17 (round 9): a part's asking price is drawn at the fitted display size
 *  (Readout 2xl, up to 78px), shrinking a long amount to fit, as the drawing
 *  has it. */
it("the part page's asking price uses the fitted Readout size (round 9, 17)", () => {
  const src = fs.readFileSync(path.join(process.cwd(), "src/app/(discover)/listings/[id]/page.tsx"), "utf8");
  const at = src.indexOf('data-testid="asking-price"');
  expect(at).toBeGreaterThan(-1);
  expect(src.slice(at, at + 200)).toMatch(/<Readout cents=\{listing\.price_cents\} size="2xl" \/>/);
});
