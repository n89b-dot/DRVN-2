/**
 * DRVN marketplace taxonomy (PRD §8.3) — condensed ~6 top-level categories
 * (USP Motorsports as reference, deliberately not a wall of dense lists).
 */

export type Category = {
  slug: string;
  label: string;
  icon: CategoryIcon;
  /** `short`: the word a chip has room for on a phone ("Turbos" for
   *  "Turbos & Superchargers"); the label where it is missing. */
  subcategories: { slug: string; label: string; short?: string }[];
};

export type CategoryIcon =
  | "turbo"
  | "engine"
  | "body"
  | "interior"
  | "brakes"
  | "wheel";

export const CATEGORIES: Category[] = [
  {
    slug: "performance",
    label: "Performance",
    icon: "turbo",
    subcategories: [
      { slug: "exhaust", label: "Exhaust & Downpipes", short: "Exhaust" },
      { slug: "intake", label: "Intakes" },
      { slug: "turbo", label: "Turbos & Superchargers", short: "Turbos" },
      { slug: "intercoolers", label: "Intercoolers & Cooling", short: "Cooling" },
      { slug: "tuning", label: "Tuning & Electronics", short: "Tuning" },
      { slug: "fueling", label: "Fueling" },
    ],
  },
  {
    slug: "engine",
    label: "Engine",
    icon: "engine",
    subcategories: [
      { slug: "internals", label: "Internals & Rotating Assembly", short: "Internals" },
      { slug: "drivetrain", label: "Drivetrain & Clutch", short: "Drivetrain" },
      { slug: "transmission", label: "Transmission" },
      { slug: "engine-mounts", label: "Mounts & Bushings", short: "Mounts" },
      { slug: "maintenance", label: "Maintenance & OEM Parts", short: "OEM parts" },
    ],
  },
  {
    slug: "exterior-body",
    label: "Exterior & Body",
    icon: "body",
    subcategories: [
      { slug: "aero", label: "Aero & Splitters", short: "Aero" },
      { slug: "bumpers", label: "Bumpers & Grilles", short: "Bumpers" },
      { slug: "hoods", label: "Hoods & Fenders", short: "Hoods" },
      { slug: "spoilers", label: "Spoilers & Wings", short: "Wings" },
      { slug: "mirrors-trim", label: "Mirrors & Trim" },
    ],
  },
  {
    slug: "interior-lighting",
    label: "Interior & Lighting",
    icon: "interior",
    subcategories: [
      { slug: "seats", label: "Seats & Harnesses", short: "Seats" },
      { slug: "steering", label: "Steering Wheels", short: "Steering wheels" },
      { slug: "gauges", label: "Gauges & Displays", short: "Gauges" },
      { slug: "headlights", label: "Headlights & Taillights", short: "Lights" },
      { slug: "interior-trim", label: "Interior Trim", short: "Trim" },
    ],
  },
  {
    slug: "brakes-suspension",
    label: "Brakes & Suspension",
    icon: "brakes",
    subcategories: [
      { slug: "big-brake-kits", label: "Big Brake Kits", short: "Big brake kits" },
      { slug: "pads-rotors", label: "Pads & Rotors" },
      { slug: "coilovers", label: "Coilovers & Springs", short: "Coilovers" },
      { slug: "sway-bars", label: "Sway Bars & Arms", short: "Sway bars" },
      { slug: "air-ride", label: "Air Ride", short: "Air ride" },
    ],
  },
  {
    slug: "wheels-tires",
    label: "Wheels & Tires",
    icon: "wheel",
    subcategories: [
      { slug: "wheels", label: "Wheels" },
      { slug: "tires", label: "Tires" },
      { slug: "spacers-hardware", label: "Spacers & Hardware", short: "Hardware" },
      { slug: "tpms", label: "TPMS & Accessories", short: "TPMS" },
    ],
  },
];

export const CONDITIONS = [
  { value: "new", label: "New" },
  { value: "like_new", label: "Like new" },
  { value: "used", label: "Used" },
  { value: "for_parts", label: "For parts" },
] as const;

export function getCategory(slug: string) {
  return CATEGORIES.find((c) => c.slug === slug);
}

/** Unknown part type is allowed; a leaf from another family is not. */
export function isValidListingCategory(category: string, subcategory?: string | null): boolean {
  const parent = getCategory(category);
  return Boolean(parent && (!subcategory || parent.subcategories.some(s => s.slug === subcategory)));
}

export function conditionLabel(value: string | null) {
  return CONDITIONS.find((c) => c.value === value)?.label ?? "";
}

export function formatPrice(cents: number) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: cents % 100 === 0 ? 0 : 2,
  }).format(cents / 100);
}
