import type { SavedCard } from "./customers";

/**
 * A card network as its own name ("Visa", "Mastercard", "American Express"),
 * from Stripe's `card.brand` value. Nothing in DRVN is set in capitals
 * (DESIGN.md), so the name is written the way the network writes it rather
 * than uppercased on screen.
 */
const NAMES: Record<string, string> = {
  amex: "American Express",
  cartes_bancaires: "Cartes Bancaires",
  diners: "Diners Club",
  discover: "Discover",
  eftpos_au: "eftpos",
  interac: "Interac",
  jcb: "JCB",
  link: "Link",
  mastercard: "Mastercard",
  unionpay: "UnionPay",
  visa: "Visa",
};

export function cardBrandName(brand: string): string {
  const key = brand.trim().toLowerCase();
  const known = NAMES[key];
  if (known) return known;
  // "unknown", the "card" fallback, or nothing: say what it is.
  if (!key || key === "unknown" || key === "card") return "Card";
  // A network Stripe adds later: its words, first letter up.
  const words = key.replaceAll("_", " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** A saved card's name on a row: "Visa •••• 4242", or "Link" for a Link wallet. */
export function savedCardName(card: Pick<SavedCard, "kind" | "brand" | "last4">): string {
  return card.kind === "link" ? "Link" : `${cardBrandName(card.brand)} •••• ${card.last4}`;
}
