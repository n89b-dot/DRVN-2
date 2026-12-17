import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { MAIL_DARK, MAIL_LIGHT } from "./palette";

const css = readFileSync(join(process.cwd(), "src/app/styles/00-tokens-base.css"), "utf8");

/** The `--name: value;` declarations of the first block that opens with `selector {`. */
function tokens(selector: string): Map<string, string> {
  const start = css.indexOf(`${selector} {`);
  expect(start, `${selector} block`).toBeGreaterThanOrEqual(0);
  const body = css.slice(start, css.indexOf("\n}", start));
  return new Map([...body.matchAll(/--([a-z0-9-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
}

describe("the email colours are the tokens (7.3d)", () => {
  it.each([
    ["light", ":root", MAIL_LIGHT],
    ["dark", '[data-theme="dark"]', MAIL_DARK],
  ] as const)("%s", (_theme, selector, palette) => {
    const found = tokens(selector);
    for (const [name, value] of Object.entries(palette)) expect(value, `--${name}`).toBe(found.get(name));
  });
});
