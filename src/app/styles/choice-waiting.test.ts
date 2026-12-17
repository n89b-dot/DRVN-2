import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * While the sell form hydrates its fieldset is disabled and its choices read
 * as waiting, in grey. The chosen one sits on black (the chip's own, then the
 * chosen piece's), where that grey was 3.26:1: axe found it on an imported
 * draft whose black arrived before the form was ready. Only choices that
 * aren't chosen go grey.
 */
const forms = readFileSync(join(process.cwd(), "src", "app", "styles", "08-forms.css"), "utf8");

describe("a waiting choice", () => {
  it("goes grey only when it isn't the chosen one", () => {
    const grey = [...forms.matchAll(/([^{}]+)\{([^}]*)\}/g)].filter(
      ([, selector, body]) => /choice__input:disabled/.test(selector) && /color:\s*var\(--ink-3\)/.test(body),
    );
    expect(grey.length).toBeGreaterThan(0);
    for (const [, selector] of grey) expect(selector.trim()).toMatch(/:not\(\.is-on\)/);
  });
});
