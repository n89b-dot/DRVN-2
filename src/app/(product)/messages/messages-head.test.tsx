import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { MessagesHead } from "./messages-head";

/** Messages' statement (6.4c): who's waiting, and never "Nothing waiting"
 *  when the count could not be read. One h1 per route. */
describe("MessagesHead", () => {
  it("says how many are waiting, as the h1 on the list", () => {
    const html = renderToStaticMarkup(<MessagesHead waiting={2} as="h1" />);
    expect(html).toMatch(/<h1[^>]*><strong>2 waiting<\/strong> on you\.<\/h1>/);
  });

  it("says nothing is waiting in words, never a zero", () => {
    const html = renderToStaticMarkup(<MessagesHead waiting={0} as="h1" />);
    expect(html).toContain("<strong>Nothing waiting</strong> on you.");
    expect(html).not.toContain("0 waiting");
  });

  it("is a paragraph beside an open conversation, whose person is the h1", () => {
    const html = renderToStaticMarkup(<MessagesHead waiting={1} as="p" />);
    expect(html).not.toContain("<h1");
    expect(html).toMatch(/<p[^>]*><strong>1 waiting<\/strong> on you\.<\/p>/);
  });

  it("a count that couldn't be read says so, and never 'Nothing waiting'", () => {
    const html = renderToStaticMarkup(<MessagesHead waiting={null} as="h1" />);
    expect(html).toContain("Couldn&#x27;t load who&#x27;s waiting on you");
    expect(html).not.toContain("Nothing waiting");
    expect(html).toMatch(/<h1[^>]*>Messages<\/h1>/);
  });
});
