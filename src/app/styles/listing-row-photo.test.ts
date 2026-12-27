import { readFileSync } from "node:fs";
import { join } from "node:path";

import postcss, { type AtRule, type Rule } from "postcss";
import { describe, expect, it } from "vitest";

/**
 * A seller's own part (ListingRow) keeps the photo and the price the row
 * had before it was rebuilt (Neil, 26 December 2026): a square photo, 68px
 * (76px where the row is one line of columns), with the field's corners,
 * and the asking price at the 22px price size.
 *
 * The row has a layout of its own: nothing in it is an `.order` piece, so
 * no rule written for the shared row (the phone's centred `.order__img`,
 * outside every layer, moved an earlier build's photo) can reach it.
 */
const sheet = (file: string) => postcss.parse(readFileSync(join(process.cwd(), "src/app/styles", file), "utf8"));
const rows = sheet("04-actions-rows.css");

const at = (rule: Rule) => (rule.parent?.type === "atrule" ? `${(rule.parent as AtRule).name} ${(rule.parent as AtRule).params}` : null);
const decls = (rule: Rule) => Object.fromEntries(rule.nodes.flatMap((n) => (n.type === "decl" ? [[n.prop, n.value]] : [])));
/** The declarations of every rule for a selector, by where the rule sits. */
function rulesFor(selector: string) {
  const found: { at: string | null; decls: Record<string, string> }[] = [];
  rows.walkRules((rule) => {
    if (rule.selectors.includes(selector)) found.push({ at: at(rule), decls: decls(rule) });
  });
  return found;
}

describe("a seller's own part keeps today's photo and price", () => {
  it("the photo is a 68px square with the field's corners", () => {
    const [base] = rulesFor(".listingrow__img");
    expect(base.at).toBe("layer components");
    expect(base.decls).toMatchObject({ width: "68px", "aspect-ratio": "1", "border-radius": "var(--radius-field)", flex: "none", overflow: "hidden" });
  });

  it("and 76px where the row is one line of columns, sized by the row's own width", () => {
    const wide = rulesFor(".listingrow__in:not(.listingrow__in--link) > .listingrow__img");
    expect(wide).toHaveLength(1);
    expect(wide[0].at).toBe("container listingrow (min-width: 900px)");
    expect(wide[0].decls.width).toBe("76px");
    const [row] = rulesFor(".listingrow");
    expect(row.decls.container).toBe("listingrow / inline-size");
  });

  it("the price is the 22px price size, at the weight and spacing it had", () => {
    const price = rulesFor(".listingrow__price");
    expect(price[0].decls).toMatchObject({
      "font-size": "var(--text-price-22)",
      "font-weight": "600",
      "line-height": "1.1",
      "letter-spacing": "-0.04em",
      "font-variant-numeric": "tabular-nums",
    });
    // No rule anywhere gives it another size.
    for (const rule of price.slice(1)) expect(rule.decls["font-size"], rule.at ?? "").toBeUndefined();
    for (const rule of rulesFor(".listingrow__in:not(.listingrow__in--link) .listingrow__price")) expect(rule.decls["font-size"]).toBeUndefined();
  });

  it("no rule outside the layers names the row: nothing there can move its pieces", () => {
    const named: string[] = [];
    sheet("11-responsive.css").walkRules((rule) => {
      if (rule.selector.includes("listingrow")) named.push(rule.selector);
    });
    expect(named).toEqual([]);
  });
});
