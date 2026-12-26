import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { MONEY_HOW, readCents, whyNotMoney } from "./money";

describe("typed money is read the way a person writes it", () => {
  it("reads a dollar sign, thousands commas, cents and spaces", () => {
    expect(readCents("1250")).toBe(125000);
    expect(readCents("1,250")).toBe(125000);
    expect(readCents("$1,250")).toBe(125000);
    expect(readCents("1,250.50")).toBe(125050);
    expect(readCents("$12,500.50")).toBe(1250050);
    expect(readCents("1,250,000")).toBe(125000000);
    expect(readCents("1250.5")).toBe(125050);
    expect(readCents(" 1 250 ")).toBe(125000);
    expect(readCents("$ 1,250")).toBe(125000);
    expect(readCents("0.50")).toBe(50);
    expect(readCents(".50")).toBe(50);
    expect(readCents("90.")).toBe(9000);
  });

  it("reads to the cent, with no rounding slip", () => {
    expect(readCents("0.29")).toBe(29);
    expect(readCents("1.15")).toBe(115);
    expect(readCents("1,005.01")).toBe(100501);
  });

  it("reads zero as zero, and leaves whether zero is allowed to the field", () => {
    expect(readCents("0")).toBe(0);
    expect(readCents("0.00")).toBe(0);
  });

  it("refuses a comma anywhere but between groups of three, never reading 12,50 as 1,250", () => {
    for (const typed of ["12,50", "1,25", "1,2500", ",250", "1,250,00", "12,5", "1,2,3"]) expect(readCents(typed), typed).toBeNull();
  });

  it("refuses less than zero, more than two figures of cents, empty text and anything that isn't an amount", () => {
    for (const typed of ["-5", "$-5", "−5", "1,250.505", "12.345", "", "   ", "$", ".", "abc", "1e3", "0x10", "Infinity", "12$", "1.2.3", null, undefined]) {
      expect(readCents(typed), String(typed)).toBeNull();
    }
  });

  it("refuses an amount too large to count in cents", () => {
    expect(readCents("99999999999999999999")).toBeNull();
  });
});

describe("a space or a second dollar sign is never guessed at", () => {
  it("reads a space only as a thousands mark, so 12 50 is never 1,250", () => {
    expect(readCents("1 250")).toBe(125000);
    expect(readCents(" $ 1 250.50 ")).toBe(125050);
    for (const typed of ["12 50", "1 25", "1 2500", "1 250,000", "12 .50"]) {
      expect(readCents(typed), typed).toBeNull();
      expect(whyNotMoney(typed), typed).toBe("Write the amount like 1,250 or 1250.50.");
    }
  });

  it("refuses a second dollar sign, and says so rather than staying silent", () => {
    expect(readCents("$$1,250")).toBeNull();
    expect(whyNotMoney("$$1,250")).toBe("Write the amount like 1,250 or 1250.50.");
  });
});

describe("a refused amount is told why", () => {
  it("says what a comma is for", () => {
    for (const typed of ["12,50", "1,2,3", "1,25.00"]) {
      expect(whyNotMoney(typed), typed).toBe("A comma only marks thousands, as in 1,250. For cents, use a point, as in 12.50.");
    }
  });

  it("says an amount can't be less than zero", () => {
    expect(whyNotMoney("-5")).toBe("An amount can't be less than zero.");
    expect(whyNotMoney("$-5")).toBe("An amount can't be less than zero.");
  });

  it("says cents are two figures", () => {
    expect(whyNotMoney("12.345")).toBe("Cents are two figures, as in 12.50.");
    expect(whyNotMoney("1,250.505")).toBe("Cents are two figures, as in 12.50.");
  });

  it("says an amount is too large", () => {
    expect(whyNotMoney("99999999999999999999")).toBe("That amount is too large.");
  });

  it("says how to write an amount when it is none of those", () => {
    for (const typed of ["abc", "1e3", "twelve", "12$", "1.2.3"]) expect(whyNotMoney(typed), typed).toBe(MONEY_HOW);
    expect(MONEY_HOW).toBe("Write the amount like 1,250 or 1250.50.");
  });

  it("has nothing to say about an amount that reads, or about empty text", () => {
    for (const typed of ["$1,250", "1250", "1,250.50", "0", "", "  ", null, undefined]) expect(whyNotMoney(typed), String(typed)).toBeNull();
  });
});

/**
 * One reader: nothing else in the app turns typed text into cents, and no
 * money field is a number input (which cannot hold a comma).
 */
describe("there is one reader of typed money", () => {
  const files: string[] = [];
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) walk(path);
      else if (/\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name)) files.push(path);
    }
  };
  walk(join(process.cwd(), "src"));
  const sources = files.map((path) => ({ path: path.slice(process.cwd().length + 1), text: readFileSync(path, "utf8") }));

  it("no code but the reader multiplies text by 100", () => {
    // `Number(<text>) * 100`, however it is wrapped.
    const found = sources.filter(({ text }) => /Number\([^()]*(?:\([^()]*\)[^()]*)*\)\s*\*\s*100/.test(text)).map(({ path }) => path);
    expect(found).toEqual(["src/lib/money.ts"]);
  });

  it("the only number inputs left are not money", () => {
    const found = sources
      .flatMap(({ path, text }) => text.split("\n").filter((line) => /type="number"/.test(line)).map(() => path))
      .sort();
    expect(found).toEqual([
      "src/app/(product)/sell/sell-form.tsx", // miles on a part
      "src/app/(product)/settings/offer-floor-form.tsx", // a percent
      "src/app/(product)/settings/shipping-section.tsx", // days
    ]);
  });
});
