import { withParams } from "@/lib/url-params";

/**
 * The way between the list of orders and one order's page (the interaction
 * review's B15): opening an order keeps the list's filters, and the order's
 * way back returns to them, as an offer's does.
 */

type ListAddress = { state?: string; status?: string; page?: string };

/** A filter is a short word (`active`, `payment_failed`); anything else is dropped. */
const word = (value: string | undefined) => (value && /^[a-z_]{1,40}$/.test(value) ? value : undefined);
/** A page past the first, as the list itself counts it (`02` is page 2); page one is the plain address. */
const later = (value: string | undefined) => {
  if (!value || !/^\d{1,15}$/.test(value)) return undefined;
  const page = Number(value);
  return page > 1 ? String(page) : undefined;
};

/** An order's address as the list links it: with the state and page the list is on. */
export function orderHref(id: string, list: ListAddress): string {
  return withParams(`/orders/${id}`, { state: word(list.state), status: word(list.status), page: later(list.page) });
}

/**
 * The list an order goes back to: the side the order is on (the order says
 * that itself, so it is right however the page was reached), then the state
 * and page its address carried from the list.
 */
export function ordersListHref(side: "sales" | "purchases", from: ListAddress): string {
  return withParams("/orders", { view: side, state: word(from.state), status: word(from.status), page: later(from.page) });
}
