// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { bottomNavItems } from "./app-shell";
import { BottomNav } from "./bottom-nav";
import { Icon } from "./icons";

/**
 * Tuner's line icons (DESIGN.md, Shape): every icon is a 2px line, and the
 * phone's bar draws them at 26px with the current one heavier.
 */
describe("line icons", () => {
  it("draw a 2px line, unfilled", () => {
    const host = document.createElement("div");
    host.innerHTML = renderToStaticMarkup(<Icon name="search" />);
    const svg = host.querySelector("svg")!;
    expect(svg.getAttribute("stroke-width")).toBe("2");
    expect(svg.getAttribute("fill")).toBe("none");
  });
});

describe("the phone bar's icons", () => {
  const css = readFileSync(join(process.cwd(), "src/app/styles/02-shell.css"), "utf8");
  const rule = (selector: string) => {
    const at = css.indexOf(`${selector} {`);
    expect(at, selector).toBeGreaterThan(-1);
    return css.slice(at, css.indexOf("}", at));
  };

  it("take their size from the bar, not a utility class", () => {
    const host = document.createElement("div");
    host.innerHTML = renderToStaticMarkup(<BottomNav items={bottomNavItems({ signedIn: true, pathname: "/home" })} />);
    const glyphs = [...host.querySelectorAll("svg")];
    expect(glyphs).toHaveLength(5);
    for (const svg of glyphs) expect(svg.getAttribute("class")).toBe("bnav__glyph");
  });

  it("are 26px, the current one's line 2.5, the plus 22px at 2.25", () => {
    expect(rule(".bnav__glyph")).toMatch(/width: 26px;[\s\S]*height: 26px;/);
    expect(rule(".bnav__item.is-here:not(.bnav__item--primary) .bnav__glyph")).toContain("stroke-width: 2.5;");
    const plus = rule(".bnav__item--primary .bnav__glyph");
    expect(plus).toMatch(/width: 22px;[\s\S]*height: 22px;/);
    expect(plus).toContain("stroke-width: 2.25;");
  });
});
