import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: vi.fn() }));

const { readFulfillmentFields } = await import("./fulfillment");

function form(fields: Record<string, string>) {
  const data = new FormData();
  const all = {
    ship_from_name: "Dana Reyes",
    street1: "880 Foundry Road",
    city: "Boise",
    state: "ID",
    postal_code: "83702",
    country: "US",
    default_handling_days: "2",
    ...fields,
  };
  for (const [key, value] of Object.entries(all)) data.set(key, value);
  return data;
}

describe("a ship-from address is held to the one address rule", () => {
  it("takes a US address with a state and a ZIP code", () => {
    expect(readFulfillmentFields(form({}))).toMatchObject({ fields: { state: "ID", postal_code: "83702", country: "US" } });
  });

  it("refuses a US address with no state, as the checkout does", () => {
    expect(readFulfillmentFields(form({ state: " " }))).toEqual({ error: "State is required for an address in this country." });
  });

  it("takes an address with no state where the country has none", () => {
    expect(readFulfillmentFields(form({ country: "GB", state: "", postal_code: "M1 3HE" }))).toMatchObject({
      fields: { state: null, postal_code: "M1 3HE", country: "GB" },
    });
  });

  it("refuses an address with no ZIP code, in the form's own words", () => {
    expect(readFulfillmentFields(form({ postal_code: "" }))).toEqual({ error: "ZIP code is required." });
  });

  it("names the other fields as the form labels them", () => {
    expect(readFulfillmentFields(form({ ship_from_name: "" }))).toEqual({ error: "Full name is required." });
    expect(readFulfillmentFields(form({ street1: "" }))).toEqual({ error: "Address line 1 is required." });
  });
});
