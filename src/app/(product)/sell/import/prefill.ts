import { parseImportUrl } from "@/lib/listing-import/policy";

/**
 * What `/sell/import?url=` may put in the link field (Tuner 6.3b): only an
 * address that starts http:// or https:// and that the import itself would
 * accept (2,048 characters at most, a real host, no name or password in it).
 * Anything else leaves the field empty. It only fills the field: nothing is
 * read until the member presses Import listing, under the rights tick.
 */
export function prefillUrl(raw: string | string[] | undefined): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!/^https?:\/\//i.test(trimmed)) return null;
  return parseImportUrl(trimmed) ? trimmed : null;
}

/**
 * True when `/sell/import?url=` carried something that is not a link the
 * import takes. The field stays empty, as above, and the page says why
 * under it, so what was typed on List a part is never dropped in silence.
 */
export function refusedUrl(raw: string | string[] | undefined): boolean {
  return typeof raw === "string" && raw.trim() !== "" && prefillUrl(raw) === null;
}

/** `?paste=1` opens the paste form (the link "Paste your listing's text instead" on List a part). */
export function opensPaste(raw: string | string[] | undefined): boolean {
  return raw === "1";
}
