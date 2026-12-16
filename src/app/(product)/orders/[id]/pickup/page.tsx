import { notFound, redirect } from "next/navigation";

import {
  Block,
  Note,
  ObjectRow,
  PageFrame,
  PageHead,
  RowList,
  RowMeta,
  RowTitle,
  SectionLabel,
  Statement,
  TextLink,
  TileHead,
} from "@/components/ui";
import { formatPrice } from "@/lib/payments/fee";
import { pickupHandoffState } from "@/lib/domain/pickup-handoff";
import { orderHasUnresolvedChargeback } from "@/lib/payments/chargeback-state";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

import { RedeemPickupForm } from "../pickup-controls";

export const metadata = { title: "Confirm pickup - DRVN" };

/**
 * The QR landing (0054): the buyer's Pickup Pass encodes
 * /orders/<id>/pickup?token=… — the seller scans it with their phone, signs
 * in if needed, and confirms the handoff. The token is single-use and only
 * ever compared as a hash server-side; this page never validates it itself.
 */
export default async function PickupRedeemPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ token?: string }>;
}) {
  const [{ id }, { token }] = await Promise.all([params, searchParams]);
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(`/orders/${id}/pickup${token ? `?token=${token}` : ""}`)}`);

  // RLS scopes orders to participants; only the seller confirms a handoff.
  const { data: order } = await supabase
    .from("orders")
    .select("id, seller_id, status, pre_dispute_status, is_collection, pickup_ready_at")
    .eq("id", id)
    .maybeSingle();
  if (!order || order.seller_id !== user.id) notFound();

  // The same rule as pickup_redeem (pickupHandoffState): a paid collection,
  // or one in an open case that was never handed over and has no unresolved
  // bank chargeback. The journal is service-role; read only for the seller.
  const handoff = pickupHandoffState(order, {
    chargebackOpen:
      order.status === "disputed" && (await orderHasUnresolvedChargeback(createAdminClient(), order.id)),
  });

  // The part changing hands, so the seller hands over the right one.
  const { data: item } = await supabase
    .from("order_items")
    .select("title, price_cents, listing_id")
    .eq("order_id", id)
    .limit(1)
    .maybeSingle();
  const { data: cover } = item?.listing_id
    ? await supabase
        .from("listing_images")
        .select("url")
        .eq("listing_id", item.listing_id)
        .order("position")
        .limit(1)
        .maybeSingle()
    : { data: null };
  const redeemable = handoff !== "done" && handoff !== "not_waiting";

  return (
    <PageFrame width="narrow" className="pb-10">
      <PageHead task>
        <SectionLabel>
          <TextLink href={`/orders/${id}`}>Order {id.slice(0, 8).toUpperCase()}</TextLink> / pickup
        </SectionLabel>
        <Statement>
          <strong>Hand it</strong> over.
        </Statement>
      </PageHead>

      <Block reveal>
        {item && (
          <RowList className="mb-4">
            <ObjectRow
              media={{ src: cover?.url ?? undefined, alt: item.title ?? "Part" }}
              actions={<b>{formatPrice(item.price_cents)}</b>}
            >
              <span className="min-w-0">
                <RowTitle as="span" className="cartline__name">{item.title ?? "Part"}</RowTitle>
                <RowMeta as="span" className="block">Collection in person</RowMeta>
              </span>
            </ObjectRow>
          </RowList>
        )}
        {handoff === "done" ? (
          <Note>This pickup is already confirmed — all done.</Note>
        ) : handoff === "not_waiting" ? (
          <Note>This order isn&apos;t waiting for a pickup handoff.</Note>
        ) : (
          <>
            {order.status === "disputed" && (
              <Note>
                The buyer reported a problem with this order. Handing it over is recorded on the
                case, which stays open until it&apos;s closed.
              </Note>
            )}
            <RedeemPickupForm orderId={id} initialToken={token} />
          </>
        )}
      </Block>

      {/* With a scanned pass, the buyer's code is the other way to confirm,
          on its own with its own grey button. */}
      {redeemable && token && (
        <Block quiet reveal className="mt-4">
          <TileHead label="Or type the buyer's code" />
          <RedeemPickupForm orderId={id} byCode />
        </Block>
      )}
    </PageFrame>
  );
}
