export type OfferRow = { id: string; status: string; expires_at?: string | null; responded_at?: string | null; counter_amount_cents?: number | null; paused?: boolean; created_at: string; listing_id: string; buyer_id: string; listings: { id: string; title: string; seller_id: string; price_cents: number } };

/** A moment in microseconds, as Postgres holds it; Date.parse alone stops at the millisecond. */
function micros(iso: string): number {
  const digits = /\.(\d+)/.exec(iso)?.[1] ?? "";
  return Math.floor(Date.parse(iso) / 1000) * 1_000_000 + Number(digits.padEnd(6, "0").slice(0, 6));
}

/** The `or` filters the list sends: each condition, `and(…)`, `or(…)`, `not` and `in.(…)`, as PostgREST reads them. */
function orFilter(expression: string): (row: OfferRow) => boolean {
  const split = (text: string) => {
    const parts: string[] = [];
    let depth = 0;
    let part = "";
    for (const char of text) {
      if (char === "(") depth += 1;
      if (char === ")") depth -= 1;
      if (char === "," && depth === 0) {
        parts.push(part);
        part = "";
      } else part += char;
    }
    return [...parts, part];
  };
  const test = (condition: string, row: OfferRow): boolean => {
    const and = condition.match(/^and\((.*)\)$/);
    if (and) return split(and[1]).every((inner) => test(inner, row));
    const or = condition.match(/^or\((.*)\)$/);
    if (or) return split(or[1]).some((inner) => test(inner, row));
    const negated = condition.match(/^(\w+)\.not\.(.*)$/);
    const [, column, operator, value] = (negated ? `${negated[1]}.${negated[2]}` : condition).match(/^(\w+)\.(\w+)\.(.*)$/)!;
    const held = (row as unknown as Record<string, string | null>)[column] ?? null;
    // As in SQL, "not" of a comparison with null is still no match; "is null" is never in doubt.
    if (negated) return operator === "is" ? held !== null : held !== null && !test(`${column}.${operator}.${value}`, row);
    if (operator === "is") return held === null;
    if (held === null) return false;
    if (operator === "eq") return held === value;
    if (operator === "neq") return held !== value;
    if (operator === "in") return value.slice(1, -1).split(",").includes(held);
    if (operator === "gt") return micros(held) > micros(value);
    if (operator === "lte") return micros(held) <= micros(value);
    throw new Error(`unexpected ${condition}`);
  };
  return (row) => split(expression).some((condition) => test(condition, row));
}

/**
 * A stand-in for PostgREST's offers table, as far as the list reads it: the
 * filters, the order asked for and nothing else (rows otherwise come as they
 * were written), the read rule that hides a paused part from its buyers when
 * the read joins it, and a range. Like PostgREST, a range that starts
 * past the last row is refused (416, PGRST103) when a count is asked for or
 * there are rows; a head read answers the count.
 */
export function fakeClient(rows: OfferRow[], { refuseRows = false } = {}) {
  const ranged: [number, number][] = [];
  function table(name: string) {
    const filters: ((row: OfferRow) => boolean)[] = [];
    let head = false;
    let range: [number, number] | null = null;
    const orders: { column: string; ascending: boolean }[] = [];
    const builder = {
      select(columns: string, options?: { count?: string; head?: boolean }) {
        head = Boolean(options?.head);
        if (columns.includes("listings!inner")) filters.push((row) => !row.paused);
        return builder;
      },
      eq(column: string, value: string) {
        filters.push((row) => (column === "listings.seller_id" ? row.listings.seller_id === value : (row as unknown as Record<string, string>)[column] === value));
        return builder;
      },
      or(expression: string) {
        filters.push(orFilter(expression));
        return builder;
      },
      in() {
        return builder;
      },
      order(column: string, { ascending = true } = {}) {
        orders.push({ column, ascending });
        return builder;
      },
      range(from: number, to: number) {
        range = [from, to];
        ranged.push(range);
        return builder;
      },
      maybeSingle: async () => ({ data: null, error: null }),
      then(resolve: (value: unknown) => void) {
        if (name !== "offers") return resolve({ data: [], error: null });
        const matched = rows.filter((row) => filters.every((f) => f(row)));
        const value = (row: OfferRow, column: string) => String((row as unknown as Record<string, unknown>)[column]);
        for (const { column, ascending } of orders.toReversed()) matched.sort((a, b) => value(a, column).localeCompare(value(b, column)) * (ascending ? 1 : -1));
        if (head) return resolve({ data: null, count: matched.length, error: null });
        if (range && (refuseRows || range[0] >= matched.length))
          return resolve({ data: null, error: { code: "PGRST103", message: "Requested range not satisfiable" } });
        return resolve({ data: range ? matched.slice(range[0], range[1] + 1) : matched, error: null });
      },
    };
    return builder;
  }
  return { client: { from: table } as never, ranged };
}

export const seller = "seller-1";
export function offers(open: number, declined: number): OfferRow[] {
  const make = (i: number, status: string): OfferRow => ({
    id: `${status}-${i}`,
    status,
    created_at: new Date(Date.UTC(2026, 11, 1, 0, i)).toISOString(),
    listing_id: "l1",
    buyer_id: "buyer-1",
    listings: { id: "l1", title: "Wheel spacers", seller_id: seller, price_cents: 10000 },
  });
  return [...Array.from({ length: open }, (_, i) => make(i, "open")), ...Array.from({ length: declined }, (_, i) => make(i, "declined"))];
}
