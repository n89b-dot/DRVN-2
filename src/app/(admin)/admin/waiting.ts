/**
 * What is waiting for a person on the console's Overview, as the phrases of
 * one sentence: disputes, reports and money (open recoveries and stuck
 * transfers), each left out when it is zero. Empty when nothing waits.
 */
export function waitingPhrases(counts: { disputes: number; reports: number; payments: number }): string[] {
  const said = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
  return [
    counts.disputes > 0 ? said(counts.disputes, "dispute", "disputes") : null,
    counts.reports > 0 ? said(counts.reports, "report", "reports") : null,
    counts.payments > 0 ? said(counts.payments, "payment", "payments") : null,
  ].filter((p): p is string => p !== null);
}

/** What follows the first phrase, which the page sets in ink: "", " and b",
 *  ", b and c". */
export function waitingAfterFirst(phrases: string[]): string {
  const rest = phrases.slice(1);
  if (rest.length === 0) return "";
  if (rest.length === 1) return ` and ${rest[0]}`;
  return `, ${rest.slice(0, -1).join(", ")} and ${rest[rest.length - 1]}`;
}
