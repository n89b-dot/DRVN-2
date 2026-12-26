/**
 * Typed money, read the way a person writes it. Every place DRVN reads an
 * amount somebody typed goes through `readCents`, in the browser and on the
 * server, so "$1,250", "1250" and "1,250.50" mean the same everywhere
 * (docs/decisions/interaction-consistency.md).
 */

/** How to write an amount: said when the text can't be read and nothing more exact can be. */
export const MONEY_HOW = "Write the amount like 1,250 or 1250.50.";

/** What a comma that isn't a thousands mark is told. */
const COMMA_SAID = "A comma only marks thousands, as in 1,250. For cents, use a point, as in 12.50.";

/**
 * The text with the space around it and its one leading "$" taken off. A
 * space inside the amount stays: it is read only as a thousands mark, so
 * "12 50" is never taken for 1,250.
 */
function bare(typed: string | null | undefined): string {
  const text = String(typed ?? "").replace(/\s/g, " ").trim();
  return text.startsWith("$") ? text.slice(1).trimStart() : text;
}

/**
 * Whole dollars, plain or with a comma (or a space) between every three
 * figures; then up to two figures of cents.
 */
const AMOUNT = /^(\d+|\d{1,3}(?:,\d{3})+|\d{1,3}(?: \d{3})+)?(?:\.(\d{0,2}))?$/;

/** Text already bared, as cents. */
function centsOf(text: string): number | null {
  const match = AMOUNT.exec(text);
  if (!match) return null;
  const [, dollars = "", part = ""] = match;
  if (!dollars && !part) return null;
  const cents = Number(dollars.replace(/[, ]/g, "") || "0") * 100 + Number(part.padEnd(2, "0"));
  return Number.isSafeInteger(cents) ? cents : null;
}

/**
 * An amount typed in dollars, as cents: "1,250", "$12,500.50", "1250.5",
 * " 1 250 ". Null for empty text and for text that isn't an amount. A comma
 * counts only as a thousands mark, between groups of three figures: "12,50"
 * is refused, never read as 1,250 or 12.50. Zero reads as zero; whether zero
 * is allowed is the caller's rule.
 */
export function readCents(typed: string | null | undefined): number | null {
  return centsOf(bare(typed));
}

/**
 * Why typed text was not read as an amount, in words for the person who
 * typed it. Null when it reads, and when nothing was typed (each field has
 * its own words for empty).
 */
export function whyNotMoney(typed: string | null | undefined): string | null {
  const text = bare(typed);
  if (!text || centsOf(text) !== null) return null;
  if (/^[-−–]/.test(text)) return "An amount can't be less than zero.";
  const point = text.indexOf(".");
  const dollars = point < 0 ? text : text.slice(0, point);
  const part = point < 0 ? "" : text.slice(point + 1);
  if (/^[\d,]+$/.test(dollars) && dollars.includes(",") && !/^\d{1,3}(,\d{3})+$/.test(dollars)) return COMMA_SAID;
  if (/^[\d,]*$/.test(dollars) && /^\d{3,}$/.test(part)) return "Cents are two figures, as in 12.50.";
  if (/^[\d,]+$/.test(dollars) && /^\d{0,2}$/.test(part)) return "That amount is too large.";
  return MONEY_HOW;
}

/**
 * A field's own refusal ("Enter a valid price."), followed by why the text
 * wasn't read when there is a reason to give ("12,50").
 */
export function unreadMoney(said: string, typed: string | null | undefined): string {
  const why = whyNotMoney(typed);
  return why ? `${said} ${why}` : said;
}
