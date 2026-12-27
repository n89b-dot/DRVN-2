import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AccountRowList } from "./account-row-list";

const accounts = [{ id: "a1", username: "kaito", display_name: "Kaito", avatar_url: null, headline: "Track builds" }];
// A button inside a link: every tap on it also opens the link.
const BUTTON_IN_A_LINK = /<a\b[^>]*>(?:(?!<\/a>)[\s\S])*<button/;

describe("AccountRowList", () => {
  it("B16: a row with a button links by its name, so the button is never inside a link", () => {
    const html = renderToStaticMarkup(<AccountRowList accounts={accounts} action={() => <button type="button">Follow</button>} />);
    expect(html).not.toMatch(BUTTON_IN_A_LINK);
    expect(html).toMatch(/<a[^>]*href="\/u\/kaito"[^>]*>Kaito<\/a>/);
    expect(html).toContain("@kaito");
    expect(html).toContain("Track builds");
    expect(html).toContain("<button");
  });

  it("a row with no button is one link to the member", () => {
    const html = renderToStaticMarkup(<AccountRowList accounts={accounts} />);
    expect(html).toMatch(/<a[^>]*class="order"[^>]*href="\/u\/kaito"|<a[^>]*href="\/u\/kaito"[^>]*class="order"/);
    expect(html).not.toContain("<button");
  });

  it("a member with no username is not linked, button or not", () => {
    const html = renderToStaticMarkup(
      <AccountRowList accounts={[{ ...accounts[0], username: null }]} action={() => <button type="button">Follow</button>} />,
    );
    expect(html).not.toContain("<a");
    expect(html).toContain("Kaito");
  });
});
