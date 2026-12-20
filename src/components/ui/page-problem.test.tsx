import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { PageProblem } from "./page-problem";

describe("PageProblem (Tuner 7.3f)", () => {
  it("says what happened as the page's one h1, the words that carry it in ink", () => {
    const html = renderToStaticMarkup(
      <PageProblem eyebrow="404" statement={<><strong>Nothing</strong> at this address.</>}>
        That page doesn&apos;t exist.
      </PageProblem>,
    );
    expect(html.match(/<h1/g)).toHaveLength(1);
    expect(html).toMatch(/<h1[^>]*><strong>Nothing<\/strong> at this address\.<\/h1>/);
    expect(html).toContain("404");
    expect(html).toContain("That page doesn&#x27;t exist.");
    // A not-found page is not an alarm.
    expect(html).not.toContain('role="alert"');
  });

  it("an error is read out, with its reference and its one way on", () => {
    const html = renderToStaticMarkup(
      <PageProblem alert eyebrow="Something failed" statement={<>This page <strong>didn&apos;t load.</strong></>} reference="4F2A9C1E" action={<button type="button">Try again</button>} />,
    );
    expect(html).toContain('role="alert"');
    expect(html).toContain("Ref 4F2A9C1E");
    expect(html).toMatch(/pageproblem__actions"><button[^>]*>Try again<\/button>/);
  });

  it("no reference, no Ref line", () => {
    expect(renderToStaticMarkup(<PageProblem eyebrow="x" statement="y" />)).not.toContain("Ref ");
  });

  it("boxed puts the line, reference and button in a white block under the head", () => {
    const html = renderToStaticMarkup(
      <PageProblem boxed eyebrow="Disputes" statement="This page couldn't be loaded." reference="R1" action={<button type="button">Try again</button>}>
        A read failed.
      </PageProblem>,
    );
    const head = html.indexOf("</h1>");
    const box = html.indexOf("pageproblem__box");
    expect(box).toBeGreaterThan(head);
    expect(html.indexOf("A read failed.")).toBeGreaterThan(box);
    expect(html.indexOf("Ref R1")).toBeGreaterThan(box);
  });
});
