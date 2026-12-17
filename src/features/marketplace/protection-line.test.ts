import fs from "node:fs";
import path from "node:path";

import { expect, it } from "vitest";

/** M-1 (round 9, 13): on a phone the Marketplace keeps its line about buyer
 *  protection for members too, not only for guests. */
it("the phone's protection line is shown signed in or out (round 9, 13)", () => {
  const src = fs.readFileSync(path.join(process.cwd(), "src/features/marketplace/page-content.tsx"), "utf8");
  const line = src.indexOf('className="mt-2 min-[640px]:hidden">');
  expect(line).toBeGreaterThan(-1);
  expect(src.slice(line, line + 160)).toContain('Every order is covered by <TextLink href="/protection">buyer protection</TextLink>');
  // No condition on the viewer just before it.
  expect(src.slice(Math.max(0, line - 80), line)).not.toMatch(/!user\s*&&/);
});
