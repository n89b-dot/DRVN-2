import { AddressFields } from "@/components/commerce";

import type { Example, ExampleMeta } from "./types";

export default { title: "Forms/AddressFields", component: AddressFields } satisfies ExampleMeta;

const names = (prefix: string) => ({
  name: `${prefix}_name`,
  line1: `${prefix}_line1`,
  line2: `${prefix}_line2`,
  city: `${prefix}_city`,
  state: `${prefix}_state`,
  postalCode: `${prefix}_postcode`,
  country: `${prefix}_country`,
});

export const Default: Example = {
  name: "A US address: the state is required",
  render: () => (
    <div className="max-w-[560px]">
      <AddressFields
        idPrefix="ex-address-us"
        names={names("us")}
        values={{ name: "Alex Moreno", line1: "2417 Larkspur Avenue", city: "Portland", state: "OR", postalCode: "97214", country: "US" }}
      />
    </div>
  ),
};

export const AnotherCountry: Example = {
  name: "Another country: the state is optional",
  render: () => (
    <div className="max-w-[560px]">
      <AddressFields
        idPrefix="ex-address-gb"
        names={names("gb")}
        values={{ name: "Sam Okafor", line1: "14 Canal Street", city: "Manchester", postalCode: "M1 3HE", country: "GB" }}
      />
    </div>
  ),
};

export const WithCompany: Example = {
  name: "With a company beside the name, as a ship-from address has",
  render: () => (
    <div className="max-w-[560px]">
      <AddressFields
        idPrefix="ex-address-co"
        names={{ ...names("co"), company: "co_company" }}
        values={{ name: "Dana Reyes", company: "Reyes Motorsport", line1: "880 Foundry Road", city: "Boise", state: "ID", postalCode: "83702", country: "US" }}
      />
    </div>
  ),
};

export const NameOnly: Example = {
  name: "Name only: someone collecting in person",
  render: () => (
    <div className="max-w-[560px]">
      <AddressFields idPrefix="ex-address-name" names={names("who")} values={{ name: "Alex Moreno" }} nameOnly />
    </div>
  ),
};
