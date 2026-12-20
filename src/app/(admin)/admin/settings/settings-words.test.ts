import { describe, expect, it } from "vitest";

import { WORKER_FAMILIES } from "@/lib/job-inventory";

import { ALERT_TRIGGERS, JOB_LABEL } from "./settings-words";

describe("console Settings names every job and alert (7.3a)", () => {
  it("gives every background job family a name a person reads", () => {
    expect(WORKER_FAMILIES.filter((family) => !JOB_LABEL[family])).toEqual([]);
  });

  it("lists every alert trigger, the stopped automatic refund included", () => {
    expect(ALERT_TRIGGERS).toHaveLength(12);
    expect(new Set(ALERT_TRIGGERS).size).toBe(ALERT_TRIGGERS.length);
  });
});
