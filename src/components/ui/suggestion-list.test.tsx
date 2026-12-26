import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { TextField } from "./form";
import { SuggestionList } from "./suggestion-list";

describe("what a text field suggests as you type", () => {
  it("is the browser's own list, one option each, under the id the field names", () => {
    expect(renderToStaticMarkup(<SuggestionList id="brands" options={["Öhlins", "KW"]} />)).toBe(
      '<datalist id="brands"><option value="Öhlins"></option><option value="KW"></option></datalist>',
    );
    expect(renderToStaticMarkup(<TextField id="brand" label="Brand" list="brands" />)).toContain('list="brands"');
  });

  it("draws nothing when there is nothing to suggest", () => {
    expect(renderToStaticMarkup(<SuggestionList id="brands" options={[]} />)).toBe("");
  });
});
