import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { Rv } from "./livesheet";

describe("Rv keeps the names and roles it is given (Tuner 1.7)", () => {
  it("passes aria, role and data attributes through to its element", () => {
    const html = renderToStaticMarkup(
      <Rv as="article" id="sheet" role="region" aria-labelledby="sheet-name" aria-describedby="sheet-note" data-testid="car-sheet">
        <h2 id="sheet-name">2019 Volkswagen Golf R</h2>
      </Rv>,
    );
    expect(html).toMatch(/^<article /);
    expect(html).toContain('aria-labelledby="sheet-name"');
    expect(html).toContain('aria-describedby="sheet-note"');
    expect(html).toContain('role="region"');
    expect(html).toContain('data-testid="car-sheet"');
    expect(html).toContain('id="sheet"');
    expect(html).toContain('data-reveal="true"');
  });
});
