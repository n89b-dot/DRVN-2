"use client";

import { useState } from "react";

import { FieldRow, HiddenField, Select, TextField } from "@/components/ui";
import { ADDRESS_LIMITS, stateRequired } from "@/lib/geo/address";
import { COUNTRIES, DEFAULT_COUNTRY_CODE } from "@/lib/geo/countries";
import { useSelectKeepsValue } from "@/lib/hooks/useSelectKeepsValue";

/** The name each part of the address is posted under. */
export type AddressFieldNames = {
  /** Left out, no name is asked for. */
  name?: string;
  /** Given, an optional Company sits beside the name. */
  company?: string;
  line1: string;
  line2: string;
  city: string;
  state: string;
  postalCode: string;
  country: string;
};

/** An address as it is stored, to fill the fields with. */
export type AddressValues = {
  name?: string | null;
  company?: string | null;
  line1?: string | null;
  line2?: string | null;
  city?: string | null;
  state?: string | null;
  postalCode?: string | null;
  /** An ISO country code. Left out, the United States. */
  country?: string | null;
};

/**
 * The one way to type an address, in the order and words of a US address:
 * Full name, Address line 1, Address line 2, City, State, ZIP code, Country.
 * A state is needed where `stateRequired` says so (`src/lib/geo/address.ts`),
 * and the server-side readers ask the same function.
 *
 * It draws fields only. The form, its other fields (an email, a phone), its
 * button and its errors are the caller's, and `names` are the names the
 * caller's action reads.
 */
export function AddressFields({
  idPrefix,
  names,
  values,
  nameOnly = false,
  fieldClassName,
}: {
  /** Starts every field's id (`checkout-ship` gives `checkout-ship-city`). */
  idPrefix: string;
  names: AddressFieldNames;
  values?: AddressValues;
  /** Ask for the name and nothing else: someone collecting in person. */
  nameOnly?: boolean;
  /** Layout only: classes for each field's block (its margin). */
  fieldClassName?: string;
}) {
  const [country, setCountry] = useState(() => values?.country || DEFAULT_COUNTRY_CODE);
  const needsState = stateRequired(country);
  const id = (part: string) => `${idPrefix}-${part}`;
  useSelectKeepsValue(id("country"), country);

  const field = { className: "!max-w-none", fieldClassName } as const;

  const name = names.name ? (
    <TextField
      {...field}
      id={id("name")}
      label="Full name"
      name={names.name}
      required
      autoComplete="name"
      maxLength={ADDRESS_LIMITS.name}
      defaultValue={values?.name ?? ""}
    />
  ) : null;

  return (
    <>
      {name && names.company ? (
        <FieldRow>
          {name}
          <TextField
            {...field}
            id={id("company")}
            label="Company"
            optional
            name={names.company}
            autoComplete="organization"
            maxLength={ADDRESS_LIMITS.company}
            defaultValue={values?.company ?? ""}
          />
        </FieldRow>
      ) : (
        name
      )}

      {!nameOnly && (
        <>
          <TextField
            {...field}
            id={id("line1")}
            label="Address line 1"
            name={names.line1}
            required
            autoComplete="address-line1"
            maxLength={ADDRESS_LIMITS.line}
            defaultValue={values?.line1 ?? ""}
          />
          <TextField
            {...field}
            id={id("line2")}
            label="Address line 2"
            optional
            name={names.line2}
            autoComplete="address-line2"
            maxLength={ADDRESS_LIMITS.line}
            defaultValue={values?.line2 ?? ""}
          />
          <FieldRow className="sm:grid-cols-3">
            <TextField
              {...field}
              id={id("city")}
              label="City"
              name={names.city}
              required
              autoComplete="address-level2"
              maxLength={ADDRESS_LIMITS.city}
              defaultValue={values?.city ?? ""}
            />
            <TextField
              {...field}
              id={id("state")}
              label="State"
              optional={!needsState}
              name={names.state}
              required={needsState}
              autoComplete="address-level1"
              maxLength={ADDRESS_LIMITS.state}
              defaultValue={values?.state ?? ""}
              hint={needsState ? "Required for an address in this country." : "Add it if your address uses one."}
            />
            <TextField
              {...field}
              id={id("postcode")}
              label="ZIP code"
              name={names.postalCode}
              required
              autoComplete="postal-code"
              // A US ZIP code is figures; a postal code elsewhere has letters.
              inputMode={country === "US" ? "numeric" : "text"}
              maxLength={ADDRESS_LIMITS.postalCode}
              defaultValue={values?.postalCode ?? ""}
            />
          </FieldRow>
          {/* The country is sent by this hidden field, which holds the
              choice in state, and not by the select: React resets a form
              after its action, and a reset never touches a hidden field. */}
          <HiddenField name={names.country} value={country} />
          <Select
            {...field}
            id={id("country")}
            label="Country"
            required
            autoComplete="country"
            value={country}
            onChange={(event) => setCountry(event.target.value)}
          >
            {COUNTRIES.map((c) => (
              <option key={c.code} value={c.code}>
                {c.name}
              </option>
            ))}
          </Select>
        </>
      )}
    </>
  );
}
