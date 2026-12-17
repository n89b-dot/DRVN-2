import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * A long word (a member's username) wraps; it never widens a block past a
 * phone's screen. An offer's own page ran to 521px at 390 with
 * "@agent7b0266041b2b48e9": its white pane was a grid with no column list,
 * so its one implicit column grew to the name, and the TileHead's end link
 * couldn't shrink. These read the rules that stop that.
 */
const STYLES = join(process.cwd(), "src", "app", "styles");
const css = (file: string) => readFileSync(join(STYLES, file), "utf8");

/** The declarations of the first rule whose selector is exactly `selector`. */
function rule(text: string, selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return text.match(new RegExp(`(?:^|\\n)\\s*${escaped}\\s*\\{([^}]*)\\}`))?.[1] ?? "";
}

describe("nothing widens a block past the screen", () => {
  it("a TileHead wraps: its end goes under a long label, and either can break", () => {
    const page = css("03-page.css");
    expect(rule(page, ".tile__head")).toMatch(/flex-wrap:\s*wrap/);
    const child = rule(page, ".tile__head > *");
    expect(child).toMatch(/min-width:\s*0/);
    expect(child).toMatch(/overflow-wrap:\s*anywhere/);
  });

  it.each([
    ["09-states-content.css", ".splitinbox__pane"],
    ["08-forms.css", ".agentblock"],
  ])("%s %s is one column that can't grow past it", (file, selector) => {
    expect(rule(css(file), selector)).toMatch(/grid-template-columns:\s*minmax\(0,\s*1fr\)/);
  });

  it("a choice row clips its sliding piece, with room for a focus ring, and nothing moves", () => {
    const row = rule(css("08-forms.css"), ".choicegroup__row");
    expect(row).toMatch(/overflow:\s*clip/);
    const pad = Number(row.match(/padding:\s*(\d+)px/)?.[1]);
    expect(row).toMatch(new RegExp(`margin:\\s*-${pad}px`));
    // The focus ring: a 2px outline 3px out.
    expect(pad).toBeGreaterThanOrEqual(5);
  });
});
