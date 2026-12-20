import { secureCookies } from "@/lib/cookie-security";
import "server-only";

import { createHmac, timingSafeEqual, randomUUID } from "node:crypto";

import { cookies } from "next/headers";

import { requireServerEnv } from "@/lib/env";
import { sameOrders } from "@/lib/same-orders";

/**
 * Guest checkout: proof that *this browser* just placed *these orders*.
 *
 * Buying is the service, so it can't be behind a signup form. But a guest has
 * no session, and the confirmation and Stripe-return surfaces still have to
 * know which orders to show. This cookie is that receipt — and nothing more:
 *
 *   · It carries order ids only, never a user id, so it can never be widened
 *     into "read this person's account".
 *   · It is HMAC-signed. The cookie lives in the buyer's own browser, so an
 *     unsigned list of ids would let anyone type someone else's order id in
 *     and read their delivery address.
 *   · There is one per checkout (second review, finding 9). Starting another
 *     never replaces it, and no reader ever adds two together.
 *   · It is httpOnly and short-lived. The durable way back to an order is the
 *     emailed magic link, which proves the buyer owns the address.
 *
 * The orders themselves are untouched: `buyer_id` stays a NOT NULL profile
 * reference, and RLS on orders/payments/messages/reviews is unchanged. A guest
 * buyer is a real (passwordless, unclaimed) account created from the email
 * they type at checkout.
 */

/** One cookie per checkout, named by its first order. */
const RECEIPT_PREFIX = "drvn_guest_orders_";
/** Long enough to finish 3DS and read the confirmation; not a login. */
const MAX_AGE_SECONDS = 60 * 60 * 6;

/**
 * Signing key. Derived from the service key — already required wherever
 * checkout runs, already server-only, and never sent to a browser — so guest
 * checkout needs no new environment configuration to be secure.
 */
function signingKey(): string {
  const secret = process.env.GUEST_RECEIPT_SECRET;
  if (secret && secret.length >= 32) return secret;
  if (process.env.NODE_ENV === "production") throw new Error("GUEST_RECEIPT_SECRET must contain at least 32 characters");
  return requireServerEnv().serviceRoleKey;
}

function sign(payload: string): string {
  return createHmac("sha256", signingKey()).update(payload).digest("base64url");
}

function verify(payload: string, signature: string): boolean {
  const expected = Buffer.from(sign(payload));
  const given = Buffer.from(signature);
  // Length check first: timingSafeEqual throws on a length mismatch.
  return expected.length === given.length && timingSafeEqual(expected, given);
}

/** `<base64url(json)>.<hmac>` */
export function encodeGuestOrders(orderIds: string[]): string {
  const payload = Buffer.from(JSON.stringify({ v: 1, purpose: "order-receipt", ids: orderIds, iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + MAX_AGE_SECONDS })).toString("base64url");
  return `${payload}.${sign(payload)}`;
}

export function decodeGuestOrders(value: string | undefined): string[] {
  return readReceipt(value)?.orderIds ?? [];
}

function readReceipt(value: string | undefined): { orderIds: string[]; issuedAt: number } | null {
  if (!value || value.length > 4096 || value.split(".").length !== 2) return null;
  const [payload, signature] = value.split(".");
  if (!payload || !signature || !verify(payload, signature)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    const now = Math.floor(Date.now() / 1000);
    if (!parsed || parsed.v !== 1 || parsed.purpose !== "order-receipt" ||
        !Number.isInteger(parsed.iat) || !Number.isInteger(parsed.exp) ||
        parsed.iat > now + 60 || parsed.exp <= now || parsed.exp - parsed.iat !== MAX_AGE_SECONDS ||
        !Array.isArray(parsed.ids) || parsed.ids.length > 50 ||
        !parsed.ids.every((id: unknown) => typeof id === "string" && /^[0-9a-f-]{36}$/i.test(id))) return null;
    return { orderIds: [...new Set<string>(parsed.ids)], issuedAt: parsed.iat };
  } catch {
    return null;
  }
}

async function verifiedReceipts() {
  return (await cookies())
    .getAll()
    .filter((cookie) => cookie.name.startsWith(RECEIPT_PREFIX))
    .flatMap((cookie) => {
      const receipt = readReceipt(cookie.value);
      return receipt && cookie.name === RECEIPT_PREFIX + receipt.orderIds[0] ? [{ name: cookie.name, ...receipt }] : [];
    })
    .sort((a, b) => b.issuedAt - a.issuedAt);
}

/** A hold lasts 15 minutes and the confirmation is read straight after, so
 *  past this a receipt can make room for another. */
const SPENT_AFTER_SECONDS = 60 * 60;
const ROOMY_RECEIPTS = 10;

/** Server Functions only: proof that this browser placed this checkout. */
export async function setGuestReceipt(orderIds: string[]) {
  if (!orderIds.length) return;
  const receipts = await verifiedReceipts();
  const name = RECEIPT_PREFIX + orderIds[0];
  // A retry of the same checkout keeps the receipt it has, and its expiry.
  if (receipts.some((receipt) => receipt.name === name && sameOrders(receipt.orderIds, orderIds))) return;
  const store = await cookies();
  if (receipts.length >= ROOMY_RECEIPTS) {
    const now = Math.floor(Date.now() / 1000);
    for (const receipt of receipts) if (now - receipt.issuedAt > SPENT_AFTER_SECONDS) store.delete(receipt.name);
  }
  store.set(name, encodeGuestOrders(orderIds), {
    path: "/",
    maxAge: MAX_AGE_SECONDS,
    sameSite: "lax",
    httpOnly: true,
    secure: secureCookies(),
  });
}

/** Each checkout this browser started, newest first: its orders, verified. */
export async function readGuestReceipts(): Promise<string[][]> {
  return (await verifiedReceipts()).map((receipt) => receipt.orderIds);
}

/** The whole of the one checkout that placed `orderId`, or null when this
 *  browser has no proof of it. The id only selects; it grants nothing. */
export async function readGuestReceiptForOrder(orderId: string): Promise<string[] | null> {
  return (await readGuestReceipts()).find((orderIds) => orderIds.includes(orderId)) ?? null;
}

/**
 * Deliberately permissive: the address only has to be plausible enough to
 * send a receipt to. Anything stricter rejects real addresses, and the real
 * verification is whether the magic link is ever opened.
 */
export function isPlausibleEmail(value: string): boolean {
  const email = value.trim();
  if (email.length < 6 || email.length > 254) return false;
  if (/\s/.test(email)) return false;
  const at = email.indexOf("@");
  if (at < 1 || at !== email.lastIndexOf("@")) return false;
  const domain = email.slice(at + 1);
  return domain.includes(".") && !domain.startsWith(".") && !domain.endsWith(".");
}

/** Opaque browser identity scopes guest attempts; email never authenticates. */
export async function guestCheckoutIdentity(): Promise<string> {
  const store = await cookies();
  const existing = store.get("drvn_checkout_identity")?.value;
  if (existing && existing.length < 256) {
    const [id, expiry, signature, extra] = existing.split(".");
    if (!extra && /^[0-9a-f-]{36}$/.test(id || "") && /^\d+$/.test(expiry || "") && Number(expiry) > Math.floor(Date.now() / 1000) && Number(expiry) <= Math.floor(Date.now() / 1000) + 86400 && verify(`checkout:${id}:${expiry}`, signature || "")) return id;
  }
  const id = randomUUID();
  const expiry = Math.floor(Date.now() / 1000) + 86400;
  store.set("drvn_checkout_identity", `${id}.${expiry}.${sign(`checkout:${id}:${expiry}`)}`, { httpOnly: true, sameSite: "lax", secure: secureCookies(), path: "/", maxAge: 86400 });
  return id;
}
