import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import postcss from "postcss";
import { describe, expect, it } from "vitest";

/**
 * Looks whose markup is gone stay gone from the stylesheet (round 9, the
 * residue): the old listings ledger and its offer lines (My listings is
 * ObjectRows since Tuner 7.2), and the old landing hero.
 */
const RETIRED = [/\.ledger(?![\w-])/, /\.ledger(--|__)/, /\.ledgeroffers/, /\[data-hero\]/];

describe("retired looks", () => {
  it("no stylesheet rule styles them", () => {
    const dir = join(process.cwd(), "src/app/styles");
    const found: string[] = [];
    for (const file of readdirSync(dir).filter((f) => f.endsWith(".css"))) {
      postcss.parse(readFileSync(join(dir, file), "utf8")).walkRules((rule) => {
        if (RETIRED.some((re) => re.test(rule.selector))) found.push(`${file}: ${rule.selector}`);
      });
    }
    expect(found).toEqual([]);
  });
});
