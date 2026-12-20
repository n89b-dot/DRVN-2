import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { PHONE_FRAME_MAX } from "@/components/ui/nav-routes";

/**
 * The frame changes at two widths (DESIGN.md "Layout"; row 4.1): the phone's
 * frame up to PHONE_FRAME_MAX, the side menu folded from one pixel wider,
 * and open from 1181px. A media query cannot read a variable, so the
 * stylesheet writes the number; this keeps every place that writes it the
 * same as the one the code names, and keeps the old 1080/1081 change from
 * coming back into the app's frame.
 */

const STYLES = __dirname;
const OPEN_FROM = 1181;

function queries(): { file: string; query: string }[] {
  return readdirSync(STYLES)
    .filter((name) => name.endsWith(".css"))
    .flatMap((file) =>
      [...readFileSync(join(STYLES, file), "utf8").matchAll(/@media\s+([^{]+)\{/g)].map((m) => ({ file, query: m[1].trim() })),
    );
}

describe("the frame's widths (row 4.1)", () => {
  it("writes the phone frame's width the way the code names it", () => {
    const near = queries().filter(({ query }) => /\b(899\.\d+|900|900\.\d+|901)px/.test(query));
    expect(near.length).toBeGreaterThan(0);
    const wrong = near.filter(
      ({ query }) =>
        !query.includes(`(max-width: ${PHONE_FRAME_MAX}px)`) && !query.includes(`(min-width: ${PHONE_FRAME_MAX + 1}px)`),
    );
    expect(wrong).toEqual([]);
  });

  it("opens the side menu at one width", () => {
    const near = queries().filter(({ query }) => /\b(1179\.\d+|1180|1180\.\d+|1181)px/.test(query));
    const wrong = near.filter(
      ({ query }) => !query.includes(`(max-width: ${OPEN_FROM - 1}px)`) && !query.includes(`(min-width: ${OPEN_FROM}px)`),
    );
    expect(wrong).toEqual([]);
  });

  it("keeps 1080/1081 only for the agent's side panel and the admin and docs bar", () => {
    const old = queries().filter(({ query }) => /\b10(79|80|81)(\.\d+)?px/.test(query));
    expect(old.map(({ file, query }) => `${file} ${query}`).sort()).toEqual([
      "05-sheets-detail.css (min-width: 1081px)",
      "11-responsive.css (max-width: 1080px)",
    ]);
  });
});
