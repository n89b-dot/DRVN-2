import { readFileSync } from "node:fs";
import { join } from "node:path";

import postcss, { type AtRule, type Container, type Document, type Rule } from "postcss";
import { describe, expect, it } from "vitest";

/**
 * A seller's own part (ListingRow): the photo sits at the row's top, level
 * with the title's first line, at every width and in both forms, a ruled
 * list (My listings) and a white row of its own (Selling).
 *
 * On a phone a row's photo is centred by `.order__img` in 11-responsive.css,
 * which is outside every layer, so a rule inside `@layer components` can
 * never answer it. The first build had the rule in the layer: it held in a
 * ruled list, which has an unlayered rule of its own, and the photo sat in
 * the middle of the row on Selling.
 */
const sheet = (file: string) => postcss.parse(readFileSync(join(process.cwd(), "src/app/styles", file), "utf8"));

const inLayer = (rule: Rule) => {
  for (let at: Container | Document | undefined = rule.parent; at; at = at.parent) if (at.type === "atrule" && (at as AtRule).name === "layer") return true;
  return false;
};
const media = (rule: Rule) => (rule.parent?.type === "atrule" && (rule.parent as AtRule).name === "media" ? (rule.parent as AtRule).params : null);
const value = (rule: Rule, prop: string) => {
  let found: string | undefined;
  rule.walkDecls(prop, (d) => {
    found = d.value;
  });
  return found;
};

describe("a seller's own part keeps its photo at the row's top", () => {
  const phone = sheet("11-responsive.css");
  const photoRules: { rule: Rule; selector: string; at: number }[] = [];
  let at = 0;
  phone.walkRules((rule) => {
    at += 1;
    if (value(rule, "align-self") === undefined) return;
    for (const selector of rule.selectors) if (selector.endsWith(".order__img")) photoRules.push({ rule, selector, at });
  });
  const own = photoRules.find((r) => r.selector === ".listingrow .order__img");
  const centred = photoRules.find((r) => r.selector === ".order__img");

  it("on a phone: top-aligned by a rule on .listingrow, outside every layer", () => {
    expect(own, "11-responsive.css needs .listingrow .order__img { align-self: start }").toBeDefined();
    expect(value(own!.rule, "align-self")).toBe("start");
    expect(inLayer(own!.rule)).toBe(false);
  });

  it("answers the rule that centres a row's photo: the same breakpoint, and after it", () => {
    expect(centred, "the phone's .order__img rule moved: check the photo still sits at the top").toBeDefined();
    expect(value(centred!.rule, "align-self")).toBe("center");
    expect(media(own!.rule)).toBe(media(centred!.rule));
    expect(own!.at).toBeGreaterThan(centred!.at);
  });

  it("nothing later moves the photo of a row again", () => {
    for (const later of photoRules.filter((r) => r.at > own!.at)) {
      expect(value(later.rule, "align-self"), later.selector).toBe("start");
    }
  });

  it("on a wide screen: the row's own rule puts everything in it at the top", () => {
    const wide = sheet("04-actions-rows.css");
    let alignItems: string | undefined;
    wide.walkRules((rule) => {
      if (rule.selectors.includes(".listingrow") && media(rule) === null) alignItems = value(rule, "align-items") ?? alignItems;
      // No rule there gives the photo of a row a place of its own.
      if (rule.selectors.some((s) => s.endsWith(".order__img"))) expect(value(rule, "align-self"), rule.selector).toBeUndefined();
    });
    expect(alignItems).toBe("flex-start");
  });
});
