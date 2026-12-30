/** Text as it is compared when somebody types it: capitals, accents and
 *  stray spaces ignored, nothing else. "ohlins" is then "Öhlins". */
export function foldText(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{M}+/gu, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}
