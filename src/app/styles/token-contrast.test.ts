import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import postcss from "postcss";
import { describe, expect, it } from "vitest";

/**
 * DESIGN.md, "What is fixed": text can be read. 4.5 to 1 against what it sits
 * on, in both themes; type of 24px and up may go to 3 to 1 on the page or on
 * a block. Checked here on the colours in 00-tokens-base.css (light on :root,
 * dark on [data-theme="dark"]), and on the stylesheet: the colours that only
 * reach 3 to 1 (`--tone`, `--panel-tone`) may only be used at 24px and up.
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

const TOKENS = join(process.cwd(), "src/app/styles/00-tokens-base.css");

function readTokens(selector: string): Record<string, string> {
  const root = postcss.parse(readFileSync(TOKENS, "utf8"));
  const out: Record<string, string> = {};
  root.walkRules((rule) => {
    if (rule.selector.trim() === selector) {
      rule.walkDecls((decl) => {
        if (decl.prop.startsWith("--")) out[decl.prop] = decl.value.trim();
      });
    }
  });
  return out;
}

/** The dark theme redefines some names and inherits the rest from :root. */
function themeTokens(theme: "light" | "dark"): Record<string, string> {
  const light = readTokens(":root");
  return theme === "light" ? light : { ...light, ...readTokens('[data-theme="dark"]') };
}

function resolveColor(tokens: Record<string, string>, name: string): RGBA {
  let val = tokens[name];
  for (let i = 0; val && i < 8; i++) {
    const ref = /^var\((--[^)]+)\)$/.exec(val);
    if (!ref) break;
    val = tokens[ref[1]];
  }
  if (!val) throw new Error(`Missing CSS token ${name}`);
  return parseColor(val);
}

function opaque(tokens: Record<string, string>, name: string): RGB {
  const [r, g, b, a] = resolveColor(tokens, name);
  if (a !== 1) throw new Error(`Expected opaque ground token for ${name}`);
  return [r, g, b];
}

const GROUNDS = ["--canvas", "--canvas-2", "--raised"] as const;
const TEXT = ["--ink", "--ink-2", "--ink-3", "--danger", "--ok", "--warn", "--info"] as const;

describe("Tuner colours can be read (DESIGN.md: 4.5 to 1, 3 to 1 at 24px and up)", () => {
  for (const theme of ["light", "dark"] as const) {
    it(`${theme}: text on the canvas, canvas-2 and a block clears 4.5 to 1`, () => {
      const t = themeTokens(theme);
      for (const ground of GROUNDS) {
        for (const text of TEXT) {
          const ratio = contrastRatio(opaque(t, text), opaque(t, ground));
          expect(ratio, `${theme} ${text} on ${ground} = ${ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(4.5);
        }
      }
      const pairs = [
        ["--on-ink", "--ink"],
        ["--panel-ink", "--panel"],
        // A control's plate on a part's photo, at rest and once chosen.
        ["--photo-plate-ink", "--photo-plate"],
        ["--photo-plate", "--photo-plate-ink"],
      ] as const;
      for (const [text, ground] of pairs) {
        const ratio = contrastRatio(opaque(t, text), opaque(t, ground));
        expect(ratio, `${theme} ${text} on ${ground} = ${ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(4.5);
      }
    });

    it(`${theme}: large type and marks clear 3 to 1`, () => {
      const t = themeTokens(theme);
      const pairs = [
        ["--tone", "--canvas"],
        ["--tone", "--raised"],
        ["--panel-tone", "--panel"],
        // The needle and an unread dot are marks, not words: 3 to 1 like any graphic.
        ["--signal", "--canvas"],
        ["--signal", "--raised"],
      ] as const;
      for (const [text, ground] of pairs) {
        const ratio = contrastRatio(opaque(t, text), opaque(t, ground));
        expect(ratio, `${theme} ${text} on ${ground} = ${ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(3);
      }
    });

    it(`${theme}: a field's hint clears 4.5 to 1 on the field, at rest and hovered (round 9, 32)`, () => {
      const t = themeTokens(theme);
      const dir = join(process.cwd(), "src/app/styles");
      // Every rule that colours a placeholder, and the grey its field is then.
      const hints: { selector: string; color: string; ground: string }[] = [];
      for (const file of readdirSync(dir).filter((f) => f.endsWith(".css"))) {
        postcss.parse(readFileSync(join(dir, file), "utf8")).walkRules((rule) => {
          if (!rule.selector.includes("::placeholder")) return;
          rule.walkDecls("color", (d) => {
            const color = /^var\((--[\w-]+)\)$/.exec(d.value.trim())?.[1];
            if (color) hints.push({ selector: rule.selector, color, ground: rule.selector.includes(":hover") ? "--canvas-3" : "--canvas-2" });
          });
        });
      }
      expect(hints.filter((h) => h.ground === "--canvas-3").length, "a hovered field's hint has its own colour").toBeGreaterThanOrEqual(2);
      for (const { selector, color, ground } of hints) {
        const ratio = contrastRatio(opaque(t, color), opaque(t, ground));
        expect(ratio, `${theme} ${selector}: ${color} on ${ground} = ${ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(4.5);
      }
    });

    it(`${theme}: a chosen (black) offer row's state is read: its word in the row's own colour, its dot ringed (round 9)`, () => {
      const t = themeTokens(theme);
      const css = readFileSync(join(process.cwd(), "src/app/styles/06-cards-feeds.css"), "utf8");
      let word: string | null = null;
      let ground: string | null = null;
      postcss.parse(css).walkRules((rule) => {
        const sels = rule.selectors.map((sel) => sel.trim());
        if (sels.includes(".offerrow.is-on")) rule.walkDecls(/^(background|color)$/, (d) => {
          if (d.prop === "background") ground = d.value;
        });
        if (sels.includes(".offerrow.is-on .statusword")) rule.walkDecls("color", (d) => void (word = d.value));
      });
      expect(ground).toBe("var(--ink)");
      // inherit: the row's own --on-ink, which clears 4.5 to 1 on --ink (above).
      expect(word, "the state's word is not left in ink on the black row").toBe("inherit");
      // A state's dot may sit too close to the black (green in light, grey in
      // dark), so every dot is ringed in the row's own colour, a mark at 3 to 1.
      let ring: string | null = null;
      postcss.parse(css).walkRules((rule) => {
        if (rule.selectors.map((sel) => sel.trim()).includes(".offerrow.is-on .statusword::before")) rule.walkDecls("outline", (d) => void (ring = d.value));
      });
      expect(ring).toBe("1px solid currentColor");
      const ratio = contrastRatio(opaque(t, "--on-ink"), opaque(t, "--ink"));
      expect(ratio, `${theme} the dot's ring on --ink = ${ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(3);
    });

    it(`${theme}: a state's words clear 4.5 to 1 on its own wash`, () => {
      const t = themeTokens(theme);
      for (const state of ["--danger", "--ok", "--warn", "--info"]) {
        for (const ground of ["--canvas", "--raised"]) {
          const wash = composite(resolveColor(t, `${state}-tint`), opaque(t, ground));
          // The state's own words, and an alert's body text (ink-2), on its wash.
          for (const text of [state, "--ink", "--ink-2"]) {
            const ratio = contrastRatio(opaque(t, text), wash);
            expect(ratio, `${theme} ${text} on ${state}-tint over ${ground} = ${ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(
              4.5,
            );
          }
        }
      }
    });
  }
});

/** The smallest a text size gets, in px: `24px`, or the floor of `clamp(24px, …)`. */
export function smallestPx(value: string): number | null {
  const px = /^(\d+(?:\.\d+)?)px$/.exec(value) ?? /^clamp\(\s*(\d+(?:\.\d+)?)px/.exec(value);
  return px ? Number(px[1]) : null;
}

/** The rules that colour text with a 3-to-1 colour at a size under 24px, or with no size of their own. */
export function smallToneRules(css: string, sizes: Record<string, string>, file = ""): string[] {
  const out: string[] = [];
  postcss.parse(css).walkRules((rule) => {
    const tone = rule.nodes.some(
      (n) => n.type === "decl" && n.prop === "color" && /var\(--(panel-)?tone\)/.test(n.value),
    );
    if (!tone) return;
    let size: number | null = null;
    rule.walkDecls(/^font(-size)?$/, (d) => {
      const name = /var\((--text-[\w-]+)\)/.exec(d.value)?.[1];
      if (name && sizes[name]) size = smallestPx(sizes[name]);
    });
    if (size === null || size < 24) out.push(`${file} ${rule.selector}: ${size ?? "no size"}`);
  });
  return out;
}

describe("the grey second tone is for type of 24px and up", () => {
  const sizes: Record<string, string> = {};
  postcss.parse(readFileSync(TOKENS, "utf8")).walkDecls(/^--text-[\w-]+$/, (d) => {
    // `--text-title` is a size; `--text-title--line-height` is not.
    if (!d.prop.includes("--", 2)) sizes[d.prop] = d.value;
  });

  it("no stylesheet rule sets --tone or --panel-tone on text under 24px", () => {
    const dir = join(process.cwd(), "src/app/styles");
    const found = readdirSync(dir)
      .filter((f) => f.endsWith(".css"))
      .flatMap((f) => smallToneRules(readFileSync(join(dir, f), "utf8"), sizes, f));
    expect(found, "--tone only reaches 3 to 1: use it at 24px and up, and say the size in the same rule").toEqual([]);
  });

  it("knows a small tone from a large one", () => {
    const s = { "--text-title": "24px", "--text-small": "14px", "--text-title-20-28": "clamp(20px, 2.4vw, 28px)" };
    expect(smallToneRules(".a { color: var(--tone); font-size: var(--text-title); }", s)).toEqual([]);
    expect(smallToneRules(".a { color: var(--tone); font-size: var(--text-small); }", s)).toHaveLength(1);
    expect(smallToneRules(".a { color: var(--tone); font-size: var(--text-title-20-28); }", s)).toHaveLength(1);
    expect(smallToneRules(".a { color: var(--panel-tone); }", s)).toHaveLength(1);
    expect(smallToneRules(".a { color: var(--ink-3); font-size: var(--text-small); }", s)).toEqual([]);
  });
});
