import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { Badge } from "./badge";
import { Block } from "./block";

const PROPS = { role: "group", "aria-labelledby": "head-1", "data-testid": "the-block", title: "Hint" } as const;

function expectAll(html: string) {
  expect(html).toContain('role="group"');
  expect(html).toContain('aria-labelledby="head-1"');
  expect(html).toContain('data-testid="the-block"');
  expect(html).toContain('title="Hint"');
}

describe("Block and Badge pass every prop to the element they draw", () => {
  it("Block, plain", () => {
    expectAll(renderToStaticMarkup(<Block {...PROPS}>Body</Block>));
  });

  it("Block with reveal", () => {
    expectAll(renderToStaticMarkup(<Block reveal {...PROPS}>Body</Block>));
  });

  it("Block with stagger", () => {
    expectAll(renderToStaticMarkup(<Block stagger={2} {...PROPS}>Body</Block>));
  });

  it("Block with immediate", () => {
    expectAll(renderToStaticMarkup(<Block immediate {...PROPS}>Body</Block>));
  });

  it("Block with href", () => {
    const html = renderToStaticMarkup(
      <Block href="/listings/1" {...PROPS}>
        Body
      </Block>,
    );
    expectAll(html);
    expect(html).toContain('href="/listings/1"');
  });

  it("Badge, plain", () => {
    expectAll(renderToStaticMarkup(<Badge {...PROPS}>Sold</Badge>));
  });

  it("Badge with href", () => {
    const html = renderToStaticMarkup(
      <Badge href="/listings/1" aria-label="Listed for sale" {...PROPS}>
        For sale
      </Badge>,
    );
    expectAll(html);
    expect(html).toContain('aria-label="Listed for sale"');
    expect(html).toContain('href="/listings/1"');
  });
});
