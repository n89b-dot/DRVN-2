import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { MessagesHead } from "./messages-head";

/** Messages' statement (6.4c): how many conversations are unread, and never
 *  "Nothing unread" when the count could not be read. One h1 per route. */
describe("MessagesHead", () => {
  it("says how many conversations are unread, as the h1 on the list", () => {
    expect(renderToStaticMarkup(<MessagesHead unread={2} as="h1" />)).toMatch(
      /<h1[^>]*><strong>2 unread<\/strong> conversations\.<\/h1>/,
    );
    expect(renderToStaticMarkup(<MessagesHead unread={1} as="h1" />)).toContain("<strong>1 unread</strong> conversation.");
  });

  it("says nothing is unread in words, never a zero, and never 'waiting'", () => {
    const html = renderToStaticMarkup(<MessagesHead unread={0} as="h1" />);
    expect(html).toContain("<strong>Nothing</strong> unread.");
    expect(html).not.toContain("0 unread");
    expect(html).not.toContain("waiting");
  });

  it("is a paragraph beside an open conversation, whose person is the h1", () => {
    const html = renderToStaticMarkup(<MessagesHead unread={1} as="p" />);
    expect(html).not.toContain("<h1");
    expect(html).toMatch(/<p[^>]*><strong>1 unread<\/strong> conversation\.<\/p>/);
  });

  it("a count that couldn't be read says so, and never 'Nothing unread'", () => {
    const html = renderToStaticMarkup(<MessagesHead unread={null} as="h1" />);
    expect(html).toContain("Couldn&#x27;t load what&#x27;s unread");
    expect(html).not.toContain("Nothing");
    expect(html).toMatch(/<h1[^>]*>Messages<\/h1>/);
  });
});
