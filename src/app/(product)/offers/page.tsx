import Link from "next/link";
import { redirect } from "next/navigation";

import { Block, Foot, PageFrame, PageHead, SellingNav, SplitView } from "@/components/ui";
import { showAskAgent } from "@/lib/agent/show-ask";
import { getPageClient, getViewer } from "@/lib/supabase/page-context";

import { HowOffersWork } from "./how-offers-work";
import { loadOffersList, OffersAttention, OffersListPane, parseOffersParams } from "./offers-list";

export const metadata = { title: "Offers - DRVN" };

/**
 * Every offer, for both sides of the marketplace: Received or Made, by
 * status, narrowed to one listing (how the seller's ledger hands one over),
 * a page at a time. Wide, the list sits beside "How offers work"; an offer
 * opens beside the list only when the member chooses it (/offers/[id]),
 * because opening one marks its messages and notices read.
 */
export default async function OffersPage({
  searchParams,
}: {
  searchParams: Promise<{ role?: string; status?: string; page?: string; offer?: string; listing?: string }>;
}) {
  const raw = await searchParams;
  // Legacy `/orders?offer=<id>` deep links land here.
  if (raw.offer) redirect(`/offers/${raw.offer}`);
  const params = parseOffersParams(raw);

  const supabase = await getPageClient();
  const user = await getViewer();
  if (!user) redirect("/login");

  // No side in the URL: someone who has never listed a part only makes
  // offers, so they open on Made rather than an empty Received.
  let role = params.role;
  if (!role) {
    const { count } = await supabase.from("listings").select("id", { count: "exact", head: true }).eq("seller_id", user.id);
    role = count ? "received" : "made";
  }
  const data = await loadOffersList(supabase, user.id, params, role);
  // TODO(6.4d, #321): SellingNav's count from readOffersNeedingAttention.
  const attention = (data.receivedOpen ?? 0) + (data.madeCountered ?? 0);

  return (
    <PageFrame>
      <SellingNav current="offers" offersCount={attention} />
      <PageHead
        task
        eyebrow={
          <>
            Negotiations
            <OffersAttention receivedOpen={data.receivedOpen} madeCountered={data.madeCountered} />
          </>
        }
        title="Offers"
        sub="Answer what's come in, track what you've sent, open any thread."
      />
      <SplitView
        show="list"
        paneLabel="How offers work"
        inbox={
          <div className="grid gap-6">
            <OffersListPane data={data} params={params} ask={await showAskAgent(user.id)} />
            {/* On a phone the pane is gone: the rules sit under the list. */}
            <Block className="@min-[860px]:hidden">
              <HowOffersWork />
            </Block>
          </div>
        }
      >
        <HowOffersWork />
      </SplitView>
      <Foot left="DRVN — offers" right={<Link href="/messages">Messages →</Link>} />
    </PageFrame>
  );
}
