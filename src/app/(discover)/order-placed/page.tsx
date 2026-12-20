import Link from "next/link";
import { redirect } from "next/navigation";

import { OrderNext, orderSteps } from "@/components/commerce";
import {
  Alert,
  Block,
  ButtonLink,
  Foot,
  Note,
  ObjectRow,
  PageFrame,
  PageHead,
  PageSub,
  Readout,
  RowList,
  RowTitle,
  SectionLabel,
  Statement,
  SummaryLine,
  TileHead,
} from "@/components/ui";
import { readGuestReceiptForOrder, readGuestReceipts } from "@/lib/guest-checkout";
import { formatPrice } from "@/lib/payments/fee";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Order placed - DRVN" };

/**
 * Where a guest lands after paying.
 *
 * A guest has no session, so /orders would bounce them to /login the instant
 * their money went through — the worst possible moment to demand an account.
 * This is the receipt for the checkout this browser just completed.
 *
 * Access is one checkout's HMAC-signed receipt, and it grants exactly the
 * orders named in it: the read is by `id IN (…)` from that cookie, so a forged
 * or replayed value resolves to nothing. `?order=` picks which receipt; without
 * it, the newest. Orders RLS is untouched — this route
 * reads through the admin client precisely because it must NOT widen what a
 * client role can see.
 *
 * The durable way back is the emailed link, which proves the address and
 * signs them in properly.
 */
export default async function OrderPlacedPage({
  searchParams,
}: {
  searchParams: Promise<{ placed?: string; processing?: string; skipped?: string; order?: string | string[] }>;
}) {
  const { processing, skipped, order } = await searchParams;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  // A signed-in buyer has a real orders surface; this page is not for them.
  if (user) redirect("/orders");

  const orderIds = order === undefined
    ? (await readGuestReceipts())[0]
    : typeof order === "string" ? await readGuestReceiptForOrder(order) : null;
  if (!orderIds) redirect("/marketplace");

  const admin = createAdminClient({ signPhotos: true }); // N455: shows listing photos
  const { data: orders } = await admin
    .from("orders")
    .select("id, status, subtotal_cents, shipping_cents, total_cents, currency, ship_name, is_collection")
    .in("id", orderIds)
    .order("created_at", { ascending: false });

  if (!orders?.length) redirect("/marketplace");

  const { data: items } = await admin
    .from("order_items")
    .select("id, order_id, title, price_cents, listing_id")
    .in("order_id", orders.map((o) => o.id));

  const listingIds = (items ?? [])
    .map((i) => i.listing_id)
    .filter((id): id is string => Boolean(id));
  const { data: images } = listingIds.length
    ? await admin
        .from("listing_images")
        .select("listing_id, url, position")
        .in("listing_id", listingIds)
        .order("position")
    : { data: [] };
  const cover = new Map<string, string>();
  for (const img of images ?? []) {
    if (!cover.has(img.listing_id)) cover.set(img.listing_id, img.url);
  }

  const total = orders.reduce((sum, o) => sum + o.total_cents, 0);
  const parts = orders.reduce((sum, o) => sum + o.subtotal_cents, 0);
  const shipping = orders.reduce((sum, o) => sum + o.shipping_cents, 0);
  const stillSettling = processing === "1" || orders.some((o) => o.status === "pending");

  return (
    <PageFrame width="narrow" className="pb-10">
      <PageHead>
        <SectionLabel>{orders.length === 1 ? "Your order" : `${orders.length} orders`}</SectionLabel>
        {stillSettling ? (
          <Statement>
            <strong>Payment</strong> confirming.
          </Statement>
        ) : (
          <Statement>That&apos;s yours.</Statement>
        )}
        <PageSub keep>
          {stillSettling
            ? "Your payment is still settling. We'll email you the moment it's confirmed — nothing else is needed from you."
            : "Paid and confirmed. The seller has been told to get it packed."}
        </PageSub>
      </PageHead>

      {/* The one thing a guest needs to know: how they get back in. Nothing
          here is black: the next thing is in their email, not on this page. */}
      <OrderNext
        className="mb-6"
        label={<SectionLabel>Next</SectionLabel>}
        steps={orderSteps(stillSettling ? "pending" : "paid", { collection: orders.every((o) => o.is_collection) })}
        stepsLabel={orders.length === 1 ? "Where your order is" : "Where your orders are"}
        note={
          <>
            An email link is on its way. It opens this order — dispatch updates, tracking and
            messages to the seller all live there. Opening it also finishes setting up your
            DRVN account, so you never need a password.
          </>
        }
      >
        <strong>Check your email</strong>
      </OrderNext>

      {skipped && (
        <Alert tone="live" className="mb-6" title={<>Some parts couldn&apos;t be included</>}>
          {skipped} — those weren&apos;t charged for.
        </Alert>
      )}

      <Block>
        <TileHead label="What you bought" end={<SectionLabel>
            Ref {orders.map((o) => o.id.slice(0, 8).toUpperCase()).join(" · ")}
          </SectionLabel>} />
        <RowList>
          {(items ?? []).map((item) => (
            <ObjectRow
              key={item.id}
              media={{
                src: item.listing_id ? cover.get(item.listing_id) : undefined,
                alt: item.title ?? "Part",
              }}
              actions={<b>{formatPrice(item.price_cents)}</b>}
            >
              <span className="min-w-0">
                <RowTitle as="span" className="cartline__name">{item.title ?? "Part"}</RowTitle>
              </span>
            </ObjectRow>
          ))}
        </RowList>
      </Block>

      {/* What it came to, said once, with its parts under it. Nothing here is
          black: the next thing is in the guest's email, not on this page. */}
      <Block className="mt-4">
        {/* "You paid" once the payment is confirmed; until then it isn't true yet. */}
        <SectionLabel className="block">{stillSettling ? "Total" : "You paid"}</SectionLabel>
        <Readout cents={total} size="m" />
        <div className="mt-4">
          <SummaryLine label="Parts" value={formatPrice(parts)} />
          <SummaryLine label="Shipping" value={orders.every((o) => o.is_collection) ? "Collecting — no shipping" : shipping > 0 ? formatPrice(shipping) : "Free"} />
        </div>
        {orders[0].ship_name && !orders[0].is_collection && (
          <Note>Going to {orders[0].ship_name}.</Note>
        )}
        <ButtonLink href="/marketplace" className="mt-4">
          Keep browsing
        </ButtonLink>
      </Block>

      <Foot
        left="DRVN — parts for modified cars"
        right={<Link href="/protection">How buyer protection works →</Link>}
      />
    </PageFrame>
  );
}
