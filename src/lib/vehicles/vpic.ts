import { reportError } from "@/lib/monitoring";

/**
 * NHTSA vPIC: free, keyless vehicle data (https://vpic.nhtsa.dot.gov/api/).
 * It reads a garage car's VIN and nothing else: the list of cars is DRVN's
 * own (catalog.ts), and matching never reads the VIN itself.
 *
 * vPIC is a government API with real outages; every function here degrades
 * to null rather than throwing, and callers treat that as "can't be looked
 * up", never as "wrong VIN".
 */

const BASE = "https://vpic.nhtsa.dot.gov/api/vehicles";

type VpicResponse<T> = { Count: number; Results: T[] };

async function vpic<T>(path: string, timeoutMs = 8000): Promise<T[] | null> {
  try {
    const res = await fetch(`${BASE}/${path}${path.includes("?") ? "&" : "?"}format=json`, {
      signal: AbortSignal.timeout(timeoutMs),
      // What a VIN says never changes; let Next keep the answer for a day.
      next: { revalidate: 86400 },
    });
    if (!res.ok) return null;
    const body = (await res.json()) as VpicResponse<T>;
    return body.Results ?? [];
  } catch (error) {
    reportError("[vpic] request failed", { path, error });
    return null;
  }
}

export type DecodedVin = {
  make: string | null;
  model: string | null;
  year: number | null;
  trim: string | null;
  engine: string | null;
  drivetrain: string | null;
  bodyClass: string | null;
};

const titleCase = (s: string) =>
  s.toLowerCase().replace(/(^|[\s-])[a-z]/g, (c) => c.toUpperCase());

/** Decodes a VIN. Null = vPIC unreachable or nothing usable came back. */
export async function decodeVin(vin: string): Promise<DecodedVin | null> {
  const result = await decodeVinResult(vin);
  return result.status === "ok" ? result.decoded : null;
}

/**
 * The same decode, telling an outage apart from a VIN vPIC answered for but
 * couldn't place — so a correct VIN isn't called wrong while vPIC is down.
 */
export async function decodeVinResult(
  vin: string
): Promise<{ status: "ok"; decoded: DecodedVin } | { status: "unavailable" } | { status: "undecoded" }> {
  const rows = await vpic<Record<string, string>>(`DecodeVinValues/${encodeURIComponent(vin)}`);
  if (rows === null) return { status: "unavailable" };
  const d = rows[0];
  if (!d) return { status: "undecoded" };

  const year = Number(d.ModelYear);
  // vPIC returns a row even for garbage; a decode without make AND year is
  // no decode at all.
  if (!d.Make || !Number.isInteger(year)) return { status: "undecoded" };

  const displacement = d.DisplacementL ? `${Number(d.DisplacementL).toFixed(1)}L` : null;
  const cylinders = d.EngineCylinders ? `${d.EngineCylinders}cyl` : null;
  const engine =
    [displacement, cylinders, d.FuelTypePrimary || null].filter(Boolean).join(" ") || null;

  return {
    status: "ok",
    decoded: {
      make: titleCase(d.Make),
      model: d.Model || null,
      year,
      trim: d.Trim || d.Series || null,
      engine,
      drivetrain: d.DriveType || null,
      bodyClass: d.BodyClass || null,
    },
  };
}
