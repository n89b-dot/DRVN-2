import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { distances, durations, easeSwell, leaveScale, pressScales } from "./index";

/** The movement values are written twice, once for CSS and once for Motion:
 *  this keeps the two the same (DESIGN.md, Movement). */
const css = readFileSync(join(process.cwd(), "src/app/styles/00-tokens-base.css"), "utf8");

function token(name: string): string {
  const found = css.match(new RegExp(`--${name}:\\s*([^;]+);`));
  if (!found) throw new Error(`--${name} is not in 00-tokens-base.css`);
  return found[1].trim();
}
const ms = (name: string) => Number(token(name).replace(/ms$/, "")) / 1000;
const px = (name: string) => Number(token(name).replace(/px$/, ""));

describe("movement values, CSS and Motion", () => {
  it("the swell curve is the same in both", () => {
    expect(token("ease-swell")).toBe(`cubic-bezier(${easeSwell.join(", ")})`);
  });

  it("every time is the same in both", () => {
    const pairs: Array<[keyof typeof durations, string]> = [
      ["press", "t-press"],
      ["pressBack", "t-press-back"],
      ["fadeOut", "t-fade-out"],
      ["fade", "t-fade"],
      ["slide", "t-slide"],
      ["settle", "t-settle"],
      ["roll", "t-roll"],
      ["rollStep", "t-roll-step"],
      ["grow", "t-grow"],
      ["choose", "t-choose"],
      ["unfold", "t-unfold"],
      ["deal", "t-deal"],
      ["dealStart", "t-deal-start"],
      ["dealStep", "t-deal-step"],
      ["trace", "t-trace"],
      ["appear", "t-appear"],
      ["say", "t-say"],
      ["sayLeave", "t-say-leave"],
      ["close", "t-close"],
      ["closeStep", "t-close-step"],
      ["leave", "t-leave"],
      ["wave", "t-wave"],
      ["riseStart", "t-rise-start"],
      ["riseStep", "t-rise-step"],
      ["wall", "t-wall"],
      ["wallWide", "t-wall-wide"],
      ["riseFade", "t-rise-fade"],
      ["swell", "t-swell"],
      ["swellStart", "t-swell-start"],
      ["arrive", "t-arrive"],
      ["arriveStep", "t-arrive-step"],
      ["tick", "t-tick"],
      ["send", "t-send"],
      ["develop", "t-develop"],
      ["turnTo", "t-turn-to"],
    ];
    for (const [motion, name] of pairs) expect(durations[motion], `--${name}`).toBeCloseTo(ms(name), 6);
  });

  it("every press, the leave and every distance are the same in both", () => {
    expect(pressScales.pill).toBe(Number(token("press-scale")));
    expect(pressScales.icon).toBe(Number(token("press-scale-icon")));
    expect(pressScales.row).toBe(Number(token("press-scale-row")));
    expect(pressScales.photo).toBe(Number(token("press-scale-photo")));
    expect(leaveScale).toBe(Number(token("leave-scale")));
    expect(distances.small).toBe(px("rise-s"));
    expect(distances.medium).toBe(px("rise-m"));
    expect(distances.large).toBe(px("rise-l"));
    expect(distances.xlarge).toBe(px("rise-xl"));
  });

  it("every distance is on the 4 pixel grid", () => {
    for (const value of Object.values(distances)) expect(value % 4).toBe(0);
  });
});
