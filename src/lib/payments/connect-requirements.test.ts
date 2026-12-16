import { describe, expect, it } from "vitest";

import { connectAccountFields, stripeRequirementsDue } from "./connect-requirements";

describe("what both Connect writers store (20261218100000)", () => {
  it("is due when Stripe lists anything currently due or past due, whatever the payouts say", () => {
    expect(stripeRequirementsDue({ requirements: { currently_due: ["external_account"], past_due: [] } } as never)).toBe(true);
    expect(stripeRequirementsDue({ requirements: { currently_due: [], past_due: ["individual.verification.document"] } } as never)).toBe(true);
    expect(stripeRequirementsDue({ requirements: { currently_due: [], past_due: [], eventually_due: ["x"] } } as never)).toBe(false);
    expect(stripeRequirementsDue({ requirements: null } as never)).toBe(false);
  });

  it("reads the three fields from the account object alone", () => {
    expect(connectAccountFields({ payouts_enabled: true, details_submitted: true, requirements: { currently_due: ["x"], past_due: [] } } as never)).toEqual({
      payouts_enabled: true,
      payout_details_submitted: true,
      payout_requirements_due: true,
    });
    expect(connectAccountFields({} as never)).toEqual({ payouts_enabled: false, payout_details_submitted: false, payout_requirements_due: false });
  });
});
