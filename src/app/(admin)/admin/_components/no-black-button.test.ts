import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * No black button on a console page (7.3 ruling): Force refund, Resolve for
 * seller and Suspend are grey like every other trigger. The one black button
 * is the submit inside the dialog they open (ActionDialog, in commerce).
 * The error page is not a record: its Try again is the page's one way on.
 */
function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return files(path);
    return /\.tsx$/.test(name) && !/\.test\.tsx$/.test(name) ? [path] : [];
  });
}

describe("console pages (7.3a)", () => {
  it("draw no black button of their own", () => {
    const pages = files(join(process.cwd(), "src/app/(admin)")).filter((file) => !/[/\\]error\.tsx$/.test(file));
    const black = pages.filter((file) =>
      /variant="live"|btn--live|buttonClass\("live"\)/.test(readFileSync(file, "utf8")),
    );
    expect(black).toEqual([]);
  });
});
