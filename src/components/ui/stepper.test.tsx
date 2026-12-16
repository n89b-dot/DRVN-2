import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { Stepper } from "./stepper";

describe("Stepper: the step running, the steps to come and the steps done read apart (6.3b)", () => {
  it("marks each state, and says done to a screen reader", () => {
    const html = renderToStaticMarkup(
      <Stepper
        steps={[
          { label: "Reading your listing", state: "done" },
          { label: "Organizing the details", state: "now" },
          { label: "Bringing over photos", state: "todo" },
          { label: "Plain step" },
        ]}
      />,
    );
    const items = html.match(/<li[^>]*>/g) ?? [];
    expect(items).toEqual([
      '<li class="step is-done">',
      '<li class="step is-now" aria-current="step">',
      '<li class="step is-todo">',
      '<li class="step">',
    ]);
    expect(html).toContain('Reading your listing<span class="sr-only">, done</span>');
  });

  it("leaves done to the step's own end when it has one", () => {
    const html = renderToStaticMarkup(<Stepper steps={[{ label: "Shipping", state: "done", end: <span>Done</span> }]} />);
    expect(html).not.toContain("sr-only");
  });
});
