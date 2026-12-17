import { readFileSync } from "node:fs";
import { join } from "node:path";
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

describe("Stepper side by side, and a stop (7.1a)", () => {
  it("lays the steps in a row and points at a stop", () => {
    const html = renderToStaticMarkup(
      <Stepper
        flow="row"
        steps={[
          { label: "Placed", state: "done" },
          { label: "In dispute", state: "stop" },
          { label: "Delivery", state: "todo" },
        ]}
      />,
    );
    expect(html).toContain('class="steps list-none p-0 m-0 steps--row"');
    expect(html.match(/<li[^>]*>/g)).toEqual([
      '<li class="step is-done">',
      '<li class="step is-stop" aria-current="step">',
      '<li class="step is-todo">',
    ]);
  });

  it("stays a list by default", () => {
    expect(renderToStaticMarkup(<Stepper steps={[{ label: "One" }]} />)).not.toContain("steps--row");
  });
});

describe("Stepper side by side on a phone (7.1c)", () => {
  const css = (name: string) => readFileSync(join(process.cwd(), "src/app/styles", name), "utf8");

  it("keeps the mark over the name: the phone's list layout skips the row", () => {
    // 11-responsive is unlayered, so a bare `.step` there beat the row's own
    // layout and set the number beside a quarter-width name.
    expect(css("11-responsive.css")).not.toMatch(/^\s*\.step\s*\{/m);
    expect(css("11-responsive.css")).toContain(".steps:not(.steps--row) > .step {");
  });

  it("never breaks a step's name inside a word", () => {
    const row = css("09-states-content.css").match(/\.steps--row \.step__t \{[^}]*\}/)?.[0] ?? "";
    expect(row).not.toContain("anywhere");
    expect(row).toContain("overflow-wrap: normal");
    // A column is at least its longest word wide.
    expect(css("09-states-content.css")).toContain("grid-auto-columns: minmax(min-content, 1fr)");
  });
});
