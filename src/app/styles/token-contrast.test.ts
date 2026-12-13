import { readFileSync } from "node:fs";
import { join } from "node:path";

import postcss from "postcss";
import { describe, expect, it } from "vitest";

/**
 * Executable WCAG 2.1 AA contrast contract for Livesheet DAY (:root) and
 * NIGHT ([data-theme="dark"]) palettes in 00-tokens-base.css.
 *
 * Checks the contrast figures docs/site/brand.md and docs/site/rules.md state:
 * if any token moves below 4.5:1 on its paired ground, CI fails.
 */

type RGB = [number, number, number];
type RGBA = [number, number, number, number];

function parseColor(raw: string): RGBA {
  const s = raw.trim();
  if (s.startsWith("#")) {
    const hex = s.slice(1);
    if (hex.length === 3) {
      return [
        parseInt(hex[0] + hex[0], 16),
        parseInt(hex[1] + hex[1], 16),
        parseInt(hex[2] + hex[2], 16),
        1,
      ];
    }
    if (hex.length === 6) {
      return [
        parseInt(hex.slice(0, 2), 16),
        parseInt(hex.slice(2, 4), 16),
        parseInt(hex.slice(4, 6), 16),
        1,
      ];
    }
  }
  const m = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)$/.exec(s);
  if (m) {
    return [Number(m[1]), Number(m[2]), Number(m[3]), m[4] === undefined ? 1 : Number(m[4])];
  }
  throw new Error(`Unsupported color syntax in 00-tokens-base.css: ${raw}`);
}

function composite(fg: RGBA, bg: RGB): RGB {
  const a = fg[3];
  return [
    fg[0] * a + bg[0] * (1 - a),
    fg[1] * a + bg[1] * (1 - a),
    fg[2] * a + bg[2] * (1 - a),
  ];
}

function relativeLuminance([r, g, b]: RGB): number {
  const lin = [r, g, b].map((c) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
}

function contrastRatio(a: RGB, b: RGB): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  const lighter = Math.max(la, lb);
  const darker = Math.min(la, lb);
  return (lighter + 0.05) / (darker + 0.05);
}

function readTokens(selector: string): Record<string, string> {
  const css = readFileSync(join(process.cwd(), "src/app/styles/00-tokens-base.css"), "utf8");
  const root = postcss.parse(css);
  const out: Record<string, string> = {};
  root.walkRules((rule) => {
    if (rule.selector.trim() === selector) {
      rule.walkDecls((decl) => {
        if (decl.prop.startsWith("--")) {
          out[decl.prop] = decl.value.trim();
        }
      });
    }
  });
  return out;
}

function resolveColor(tokens: Record<string, string>, name: string): RGBA {
  let val = tokens[name];
  if (!val) throw new Error(`Missing CSS token ${name}`);
  const varMatch = /^var\((--[^)]+)\)$/.exec(val);
  if (varMatch) val = tokens[varMatch[1]];
  return parseColor(val);
}

function opaque(tokens: Record<string, string>, name: string): RGB {
  const [r, g, b, a] = resolveColor(tokens, name);
  if (a !== 1) throw new Error(`Expected opaque ground token for ${name}`);
  return [r, g, b];
}

describe("Livesheet token WCAG AA contrast (4.5:1)", () => {
  for (const [themeName, selector] of [
    ["DAY (:root)", ":root"],
    ['NIGHT ([data-theme="dark"])', '[data-theme="dark"]'],
  ] as const) {
    it(`${themeName} text/ground and status-chip pairs all clear 4.5:1`, () => {
      const tokens = readTokens(selector);
      const grounds = ["--paper", "--tile"] as const;
      const textTokens = ["--ink", "--dim", "--live", "--ok", "--warn", "--info"] as const;

      for (const ground of grounds) {
        const bg = opaque(tokens, ground);
        for (const text of textTokens) {
          const fg = opaque(tokens, text);
          const ratio = contrastRatio(fg, bg);
          expect(ratio, `${themeName} ${text} on ${ground} = ${ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(4.5);
        }
      }

      // on-ink over --ink and --live CTA fills
      for (const fill of ["--ink", "--live"] as const) {
        const ratio = contrastRatio(opaque(tokens, "--on-ink"), opaque(tokens, fill));
        expect(ratio, `${themeName} --on-ink on ${fill} = ${ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(4.5);
      }

      // Status chip text on composited status tint over --paper and --tile
      for (const [text, tint] of [
        ["--live-text", "--live-tint"],
        ["--ok-text", "--ok-tint"],
        ["--warn-text", "--warn-tint"],
        ["--info-text", "--info-tint"],
      ] as const) {
        for (const base of grounds) {
          const bg = composite(resolveColor(tokens, tint), opaque(tokens, base));
          const ratio = contrastRatio(opaque(tokens, text), bg);
          expect(ratio, `${themeName} ${text} on ${tint} over ${base} = ${ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(4.5);
        }
      }
    });
  }
});
