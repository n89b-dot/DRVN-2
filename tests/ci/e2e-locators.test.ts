import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";

import { describe, expect, it } from "vitest";

/**
 * Browser tests find things the way a person does: by role and accessible
 * name, by label or text, and by `data-testid` only where none of those can
 * say which element is meant. A style name is not a way to find anything:
 * the Tuner build (docs/plans/2026-12-tuner-build.md, row 1.7) changes or
 * removes most of them, and a test that leans on one breaks with the look,
 * not with the behaviour.
 *
 * Refused in e2e/: a class selector (`.order`, `main section.deck`) handed to
 * `locator`, `querySelector(All)`, `$`/`$$`, `$eval`/`$$eval`,
 * `waitForSelector`, `closest` or `matches` (with or without a type
 * argument); a `[class…]` attribute
 * selector; `toHaveClass`; reading `className` or `classList`.
 */

const ROOT = resolve(__dirname, "..", "..");
const E2E = join(ROOT, "e2e");

/** Deliberate exceptions, each with its reason. Keyed by file, then a text the line contains. */
const ALLOWED: { file: string; contains: string; why: string }[] = [
  {
    file: "a11y.spec.ts",
    contains: 'element.className = "text-live"',
    why: "The exact colour test for live text: it builds its own sample with the class. Row 3.1 replaces it with the button colour test.",
  },
];

const SELECTOR_CALL =
  /\b(?:locator|querySelector|querySelectorAll|\$|\$\$|\$eval|\$\$eval|waitForSelector|closest|matches)(?:<[^>()]*>)?\(\s*(["'`])((?:\\.|(?!\1).)*)\1/g;
/** A class selector: a dot that starts a name, not inside an attribute value or a number. */
const CLASS_SELECTOR = /(^|[\s>+~,(:\]a-zA-Z0-9*)])\.(-?[A-Za-z_][\w-]*|[A-Za-z_\\][\w\\:-]*)/;

function stripAttributeValues(selector: string): string {
  return selector.replace(/\[[^\]]*\]/g, (attr) => (/^\[class/.test(attr) ? attr : "[]"));
}

function files(): string[] {
  return readdirSync(E2E)
    .filter((f) => /\.(ts|mts)$/.test(f))
    .sort();
}

function styleNameLocators(file: string, source: string): string[] {
  const found: string[] = [];
  source.split("\n").forEach((line, i) => {
    if (ALLOWED.some((a) => a.file === file && line.includes(a.contains))) return;
    const where = `e2e/${file}:${i + 1}`;
    for (const match of line.matchAll(SELECTOR_CALL)) {
      const selector = stripAttributeValues(match[2].replace(/\$\{[^}]*\}/g, "x"));
      if (CLASS_SELECTOR.test(selector) || /\[class[*^~|$]?=/.test(selector)) {
        found.push(`${where} finds by style name: ${match[2]}`);
      }
    }
    if (/\btoHaveClass\(/.test(line)) found.push(`${where} checks a style name with toHaveClass`);
    if (/\.(className|classList)\b/.test(line)) found.push(`${where} reads or writes className/classList`);
    if (/getAttribute\(\s*["']class["']/.test(line)) found.push(`${where} reads the class attribute`);
  });
  return found;
}

describe("browser tests find things by role, not by style name (Tuner 1.7)", () => {
  it("no e2e file finds an element by a style name", () => {
    const problems = files().flatMap((file) => styleNameLocators(file, readFileSync(join(E2E, file), "utf8")));
    expect(
      problems,
      "Find it by role and name (getByRole), label, text, or a data-testid on the element; see tests/ci/e2e-locators.test.ts",
    ).toEqual([]);
  });

  it("the check catches the forms it is meant to", () => {
    const sample = [
      'page.locator(".order").filter({ hasText: "x" })',
      'page.locator("main section.deck")',
      "document.querySelector(\".buybar--wide\")",
      'el.closest(".tile")',
      "page.locator(`.mosaic a.marketplace-card__link`)",
      'page.locator("aside.max-lg\\\\:hidden")',
      'page.locator("[class*=chip]")',
      "await expect(row).toHaveClass(/is-on/)",
      'document.querySelector<HTMLElement>(".modrow__lab")',
    ].join("\n");
    expect(styleNameLocators("sample.ts", sample)).toHaveLength(9);
  });

  it("the check leaves role, id, data-testid, element and attribute selectors alone", () => {
    const sample = [
      'page.getByRole("button", { name: "Send" })',
      'page.locator("#main")',
      'page.locator("[data-testid=order-row]")',
      'page.locator("main footer")',
      'page.locator(\'img[src*="storage.example"]\')',
      'page.locator("input[name=price]")',
      'page.locator("a[href$=\'.jpg\']")',
      'page.locator("html")',
    ].join("\n");
    expect(styleNameLocators("sample.ts", sample)).toEqual([]);
  });
});
