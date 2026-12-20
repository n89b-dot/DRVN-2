import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { ConditionSummary, conditionSummaryDraws } from "./condition-summary";

/** "As purchased" asks this before drawing its heading, so an order whose
 *  frozen snapshot is empty shows no heading with nothing under it (7.1d). */
describe("conditionSummaryDraws says whether ConditionSummary draws anything (7.1d)", () => {
  it("is false for no snapshot, an empty one, and one with only empty parts", () => {
    expect(conditionSummaryDraws(null)).toBe(false);
    expect(conditionSummaryDraws({})).toBe(false);
    expect(conditionSummaryDraws({ grade: null, condition: "", checklist: {}, compatibility_notes: null })).toBe(false);
    expect(renderToStaticMarkup(<ConditionSummary snapshot={{}} />)).toBe("");
  });

  it("is true for a grade, a condition, a checklist answer or notes, and the summary draws then", () => {
    for (const snapshot of [{ grade: "a" }, { condition: "used" }, { checklist: { no_leaks: "yes" } }, { compatibility_notes: "Fits with spacers" }]) {
      expect(conditionSummaryDraws(snapshot)).toBe(true);
      expect(renderToStaticMarkup(<ConditionSummary snapshot={snapshot} />)).not.toBe("");
    }
  });
});
