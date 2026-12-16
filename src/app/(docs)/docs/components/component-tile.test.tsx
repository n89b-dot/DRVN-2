import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { RegistryText } from "./component-tile";

describe("the registry's text on /docs/components (Tuner 3.4)", () => {
  it("draws `code` as code and **bold** as bold, and leaves the rest as it is", () => {
    expect(renderToStaticMarkup(<RegistryText text={'Use `Block`, say **once**, and "quote" it.'} />)).toBe(
      "Use <code class=\"rounded-field bg-canvas-2 px-1 text-ink\">Block</code>, say <strong>once</strong>, and &quot;quote&quot; it.",
    );
  });

  it("leaves a lone mark alone", () => {
    expect(renderToStaticMarkup(<RegistryText text="2 * 3, a ` mark, ** and" />)).toBe("2 * 3, a ` mark, ** and");
  });
});
