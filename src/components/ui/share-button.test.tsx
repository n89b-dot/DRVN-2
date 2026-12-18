import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { ShareButton } from "./share-button";

/** ShareButton passes every pill size on to Button, and a quiet one has none. */
describe("ShareButton's sizes", () => {
  it("draws the small and the large pill it is given", () => {
    expect(renderToStaticMarkup(<ShareButton url="/u/someone" size="s" />)).toMatch(/class="[^"]*\bbtn--s\b/);
    expect(renderToStaticMarkup(<ShareButton url="/u/someone" size="l" />)).toMatch(/class="[^"]*\bbtn--l\b/);
    expect(renderToStaticMarkup(<ShareButton url="/u/someone" />)).not.toMatch(/\bbtn--[sl]\b/);
  });

  it("gives a quiet one no size", () => {
    expect(renderToStaticMarkup(<ShareButton url="/u/someone" variant="quiet" size="l" />)).not.toMatch(/\bbtn--[sl]\b/);
  });
});
