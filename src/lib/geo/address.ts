/**
 * The rules every address on DRVN is held to, wherever it is typed: the
 * delivery address at checkout and the ship-from address in Settings. The
 * address form (`AddressFields`) and both server-side readers ask here, so
 * the page and the server never disagree about what is missing.
 */

/** Where an address must name a state, province or territory. */
const STATE_REQUIRED = new Set(["US", "CA", "AU"]);

/** The longest each part of an address may be. */
export const ADDRESS_LIMITS = {
  name: 80,
  company: 80,
  line: 120,
  city: 80,
  state: 40,
  postalCode: 20,
} as const;

/** Whether an address in this country must name a state. */
export function stateRequired(country: string | null | undefined): boolean {
  return STATE_REQUIRED.has((country ?? "").trim().toUpperCase());
}

/**
 * What is wrong with an address's state and ZIP code, in words for the
 * person who typed it, or null when both stand. A ZIP or postal code is
 * needed everywhere and is at most 20 characters; its shape is not checked,
 * since it differs by country.
 */
export function addressProblem(address: {
  country: string | null | undefined;
  state: string | null | undefined;
  postalCode: string | null | undefined;
}): string | null {
  const postalCode = (address.postalCode ?? "").trim();
  if (!postalCode) return "ZIP code is required.";
  if (postalCode.length > ADDRESS_LIMITS.postalCode) {
    return `Keep the ZIP code to ${ADDRESS_LIMITS.postalCode} characters or fewer.`;
  }
  if (stateRequired(address.country) && !(address.state ?? "").trim()) {
    return "State is required for an address in this country.";
  }
  return null;
}
