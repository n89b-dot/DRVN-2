import { ConditionSummary } from "@/components/commerce";

import type { Example, ExampleMeta } from "./types";

export default { title: "Buying and selling/ConditionSummary", component: ConditionSummary } satisfies ExampleMeta;

export const Default: Example = {
  name: "Graded, with the exhaust's checklist",
  render: () => (
    <div className="max-w-[460px]">
      <ConditionSummary
        category="performance"
        snapshot={{
          condition: "used",
          grade: "a",
          checklist: { working_pull: "yes", no_leaks: "yes", photos_actual: "yes", complete: "unknown" },
          compatibility_notes: "Came off a 2019 Volkswagen Golf R. Valve plugs included.",
        }}
      />
    </div>
  ),
};

export const Defect: Example = {
  name: "Grade C, a no answer",
  render: () => (
    <div className="max-w-[460px]">
      <ConditionSummary
        category="wheels-tires"
        snapshot={{
          condition: "used",
          grade: "c",
          checklist: { straight: "yes", no_curb: "no", tread_stated: "unknown", photos_actual: "yes" },
        }}
      />
    </div>
  ),
};

export const Ungraded: Example = {
  name: "New, no grade",
  render: () => (
    <div className="max-w-[460px]">
      <ConditionSummary snapshot={{ condition: "new" }} />
    </div>
  ),
};

export const Snapshot: Example = {
  name: "From an order whose listing is gone",
  render: () => (
    <div className="max-w-[460px]">
      <ConditionSummary
        label="Condition when bought"
        note="Frozen when the order was paid on Dec 11, 2026."
        snapshot={{ grade: "b", checklist: { fully_working: "yes", no_damage: "no" } }}
      />
    </div>
  ),
};
