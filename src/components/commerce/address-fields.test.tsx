// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { AddressFields, type AddressFieldNames } from "./address-fields";

const NAMES: AddressFieldNames = {
  name: "ship_from_name",
  line1: "street1",
  line2: "street2",
  city: "city",
  state: "state",
  postalCode: "postal_code",
  country: "country",
};

let root: Root;
let host: HTMLDivElement;

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const draw = (props: Partial<Parameters<typeof AddressFields>[0]> = {}) =>
  act(() =>
    root.render(
      <form>
        <AddressFields idPrefix="a" names={NAMES} {...props} />
      </form>,
    ),
  );
const labels = () => [...host.querySelectorAll("label.field__label")].map((label) => label.textContent);
const input = (name: string) => host.querySelector<HTMLInputElement>(`input[name="${name}"]:not([type=hidden])`)!;
const country = () => host.querySelector<HTMLSelectElement>("#a-country")!;
const choose = (code: string) =>
  act(() => {
    country().value = code;
    country().dispatchEvent(new Event("change", { bubbles: true }));
  });
const sent = () => Object.fromEntries(new FormData(host.querySelector("form")!));

describe("the one address form", () => {
  it("asks in a US address's words and order", () => {
    draw();
    expect(labels()).toEqual(["Full name", "Address line 1", "Address line 2 optional", "City", "State", "ZIP code", "Country"]);
  });

  it("gives every field the token a phone fills it from", () => {
    draw({ names: { ...NAMES, company: "company" } });
    const tokens = Object.fromEntries(
      [...host.querySelectorAll<HTMLInputElement | HTMLSelectElement>("input:not([type=hidden]), select")].map((el) => [el.id, el.getAttribute("autocomplete")]),
    );
    expect(tokens).toEqual({
      "a-name": "name",
      "a-company": "organization",
      "a-line1": "address-line1",
      "a-line2": "address-line2",
      "a-city": "address-level2",
      "a-state": "address-level1",
      "a-postcode": "postal-code",
      "a-country": "country",
    });
  });

  it("starts on the United States, where a state is required and a ZIP code is figures", () => {
    draw();
    expect(country().value).toBe("US");
    expect(input("state").required).toBe(true);
    expect(input("postal_code").inputMode).toBe("numeric");
  });

  it("stops requiring a state, and takes letters in the postal code, when the country has no states", () => {
    draw();
    choose("GB");
    expect(input("state").required).toBe(false);
    expect(labels()).toContain("State optional");
    expect(input("postal_code").inputMode).toBe("text");
    choose("CA");
    expect(input("state").required).toBe(true);
  });

  it("posts each part under the caller's own names, the country from the choice", () => {
    draw({ values: { name: "Dana Reyes", line1: "880 Foundry Road", city: "Boise", state: "ID", postalCode: "83702", country: "US" } });
    choose("AU");
    expect(sent()).toEqual({
      ship_from_name: "Dana Reyes",
      street1: "880 Foundry Road",
      street2: "",
      city: "Boise",
      state: "ID",
      postal_code: "83702",
      country: "AU",
    });
  });

  it("keeps the chosen country when the form is reset", () => {
    draw({ values: { country: "GB" } });
    expect(country().value).toBe("GB");
    choose("JP");
    act(() => host.querySelector("form")!.reset());
    expect(country().value).toBe("JP");
    expect(sent().country).toBe("JP");
  });

  it("puts an optional Company beside the name when the caller names one", () => {
    draw({ names: { ...NAMES, company: "company" } });
    expect(labels().slice(0, 2)).toEqual(["Full name", "Company optional"]);
  });

  it("asks for the name alone when that is all that is needed", () => {
    draw({ nameOnly: true });
    expect(labels()).toEqual(["Full name"]);
    expect(sent()).toEqual({ ship_from_name: "" });
  });

  it("asks for no name when the caller has none to post", () => {
    draw({ names: { ...NAMES, name: undefined } });
    expect(labels()[0]).toBe("Address line 1");
  });
});
