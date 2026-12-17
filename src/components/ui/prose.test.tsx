import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { Alert } from "./alert";
import { Prose, sectionId } from "./prose";

describe("Prose (7.3c)", () => {
  it("builds its contents from the text's own h2s, keeping an id it has and giving one to the rest", () => {
    const show = true;
    const html = renderToStaticMarkup(
      <Prose contents>
        <h2>1. What DRVN is</h2>
        <p>A platform.</p>
        {show && (
          <>
            <h2 id="copyright">9. Your content and other people&apos;s copyright</h2>
            <p>Yours.</p>
          </>
        )}
        <Alert title="Inside">
          <h2>Not a section</h2>
        </Alert>
      </Prose>,
    );
    expect(html).toContain('<h2 id="what-drvn-is">1. What DRVN is</h2>');
    expect(html).toContain('<h2 id="copyright">');
    expect(html).toContain('href="#what-drvn-is"');
    expect(html).toContain('href="#copyright"');
    expect(html).not.toContain('href="#not-a-section"');
    expect(html).toContain("2 sections");
    expect(html).toContain('aria-label="Contents"');
    expect(html).toContain('class="prose prose--contents"');
  });

  it("draws no contents list without the option, or with no h2 to list", () => {
    expect(renderToStaticMarkup(<Prose><h2>One</h2></Prose>)).not.toContain("toc");
    expect(renderToStaticMarkup(<Prose contents><p>Only a paragraph.</p></Prose>)).not.toContain("toc");
  });

  it("puts the foot under the text, in its column", () => {
    const html = renderToStaticMarkup(<Prose foot={<nav aria-label="Policies">Terms</nav>}><p>Text.</p></Prose>);
    expect(html).toContain('<div class="prose__text"><p>Text.</p><div class="prose__foot"><nav aria-label="Policies">Terms</nav></div></div>');
  });

  it("makes an address from a heading's words, without its number", () => {
    expect(sectionId("7. Dispatch, collection and cancellation")).toBe("dispatch-collection-and-cancellation");
    expect(sectionId("Who else sees it")).toBe("who-else-sees-it");
    expect(sectionId("What's public")).toBe("whats-public");
  });
});
