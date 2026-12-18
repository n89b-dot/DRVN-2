import { cookies } from "next/headers";

import { CategoryTiles, PartCard, PartGrid } from "@/components/commerce";
import {
  Alert,
  Block,
  BottomNav,
  Button,
  ButtonLink,
  Foot,
  type FootColumn,
  LivesheetBar,
  PageFrame,
  Panel,
  Readout,
  Ruler,
  SectionLabel,
  Statement,
  SuggestingSearchField,
  TextLink,
  TileHead,
  type ListingCardData,
} from "@/components/ui";
import { BOTTOM_NAV_PUBLIC } from "@/components/ui/nav-routes";
import { DISPUTE_WINDOW_DAYS } from "@/features/commerce/disputes";
import { VehicleFilterField } from "@/features/marketplace/vehicle-filter-field";
import { resolveImportConfig } from "@/lib/listing-import/config";
import { CARD_COLUMNS, hydrateListingCards } from "@/lib/marketplace/query";
import { categoryHref } from "@/lib/marketplace/state";
import { reportError } from "@/lib/monitoring";
import { PLATFORM_FEE_BPS } from "@/lib/payments/fee";
import { payoutHoldDaysFor, readPayoutHoldPolicy, type PayoutHoldPolicy } from "@/lib/payments/payout-hold";
import { LANDING_DESCRIPTION, LANDING_SUB } from "@/lib/share-copy";
import { createPublicClient } from "@/lib/supabase/public";

/** Members never see this page (the proxy sends them to /home), so selling
 *  and adding a car start with an account, and the intent survives sign-up. */
const SELL_HREF = "/signup?next=%2Fsell";
const IMPORT_HREF = "/signup?next=%2Fsell%2Fimport";
const ADD_CAR_HREF = "/signup?next=%2Fgarage";

/** Parts read for "For sale now": enough for two full rows at the widest
 *  (five across); PartGrid `twoRows` draws two rows at every width. */
const FOR_SALE_SHOWN = 10;

const LISTING_COLUMNS = `${CARD_COLUMNS}, status` as const;

export const metadata = {
  title: "DRVN — The parts marketplace for modified cars",
  description: LANDING_DESCRIPTION,
  alternates: { canonical: "/" },
  openGraph: {
    title: "DRVN — the parts marketplace for modified cars",
    description: LANDING_SUB,
    url: "/",
    type: "website",
  },
};

/** The seller's fee in words ("10%"), from the constant the sale uses. */
const FEE_PERCENT = `${PLATFORM_FEE_BPS / 100}%`;

type ForSale = { status: "ok"; cards: ListingCardData[] } | { status: "failed" };

/**
 * The newest parts for sale, or "failed" when they could not be read: a
 * failed read is said, never drawn as an empty shop. The shared copy of
 * public data (`createPublicClient({ maxAge })`) only keeps answers the
 * database gave with a 200, so a failure is never served again from it.
 */
async function readForSale(supabase: ReturnType<typeof createPublicClient>): Promise<ForSale> {
  const { data, error } = await supabase
    .from("listings")
    // rows-bounded: .limit(FOR_SALE_SHOWN)
    .select(LISTING_COLUMNS)
    .eq("status", "active")
    .order("created_at", { ascending: false })
    .limit(FOR_SALE_SHOWN);
  if (error) {
    reportError("[landing] parts for sale failed", error);
    return { status: "failed" };
  }
  try {
    return { status: "ok", cards: await hydrateListingCards(supabase, data ?? []) };
  } catch (err) {
    reportError("[landing] parts for sale: cards failed", err);
    return { status: "failed" };
  }
}

/**
 * The front door (PRD F-1, Tuner 6.5): what DRVN is, and on the first screen
 * the ways in: search, Shop all parts, Sell my parts and the categories.
 *
 * Three blocks, in order at every width: the intro (the statement, its line,
 * the search, the two buttons, with the categories beside it from 1024 and
 * under it on a phone); "What do you drive?" as a section of its own; then
 * the newest parts for sale. The search field is the page's own
 * only where the bar has just an icon (900px and down); wider, the bar's
 * field is the one.
 *
 * Nothing here says a part fits a car or counts the parts: the picker sends
 * the visitor to the Marketplace, which says fit in the listing's own words.
 * Every promise below comes from the code that keeps it: the fee from
 * PLATFORM_FEE_BPS, the payout from the owner's hold setting (left out when
 * it can't be read), the window to report a problem from
 * DISPUTE_WINDOW_DAYS, and importing only while the importer is on.
 */
export default async function LandingPage() {
  // Only signed-out visitors reach this page and it is the same for all of
  // them, so the parts come from the one-minute shared copy.
  const supabase = createPublicClient({ maxAge: 60, kinds: ["listings", "cars", "profiles", "engagement"] });
  const jar = await cookies();
  const night = jar.get("ls-theme")?.value === "night";

  const [forSale, payoutPolicy] = await Promise.all([readForSale(supabase), readPayoutHoldPolicy(supabase)]);
  const importOn = resolveImportConfig().aiMode !== "disabled";

  return (
    <div className="pubpage min-h-screen">
      <LivesheetBar signedIn={false} initialNight={night} />

      <PageFrame as="main">
        <div className="door">
          <div className="door__lead">
            <Statement as="h1" size="lead">
              The parts marketplace <strong>for modified cars.</strong>
            </Statement>
            {/* The pitch leads with fit and buyer protection (F-1). */}
            <p className="door__line">
              Shop parts for what you drive, and every order is covered by <TextLink href="/protection">buyer protection</TextLink>.
            </p>

            <form action="/marketplace" role="search" data-parts-search className="door__search">
              <SuggestingSearchField label="Search parts" placeholder="Search parts" endpoint="/api/search/suggest" />
            </form>

            <div className="flex flex-wrap gap-2">
              <ButtonLink href="/marketplace" variant="live">
                Shop all parts
              </ButtonLink>
              <ButtonLink href={SELL_HREF}>Sell my parts</ButtonLink>
            </div>
          </div>

          <section className="door__cats" aria-labelledby="door-cats">
            <h2 id="door-cats" className="sr-only">
              Shop by category
            </h2>
            <CategoryTiles size="large" label="Categories" />
          </section>
        </div>

        <section className="door__drive" aria-labelledby="door-drive">
          <div className="door__words">
            <Statement as="h2" size="l" id="door-drive">
              What do <strong>you drive?</strong>
            </Statement>
            {/* /marketplace?vehicle= shows the parts whose seller listed that
                car in their fitment, and the parts that came off one
                (listing_vehicle_fit). */}
            <p className="door__line">
              Tell us the car and see parts sellers have listed for it, or taken off one like it. Fitment is always the
              seller&apos;s word, so check it against your car.
            </p>
          </div>
          <form action="/marketplace" method="get" className="door__pick" aria-labelledby="door-drive">
            <VehicleFilterField initial={null} side />
            <Button type="submit" variant="live">
              Show parts
            </Button>
          </form>
        </section>

        {forSale.status === "failed" ? (
          <section className="door__parts" aria-labelledby="door-sale">
            <TileHead as="h2" label={<span id="door-sale">For sale now</span>} />
            <Alert tone="live" title="Couldn't load the parts for sale" after={<TextLink href="/marketplace">Open the Marketplace →</TextLink>}>
              Refresh the page to try again.
            </Alert>
          </section>
        ) : forSale.cards.length > 0 ? (
          <section className="door__parts" aria-labelledby="door-sale">
            <TileHead
              as="h2"
              label={<span id="door-sale">For sale now</span>}
              end={<TextLink href="/marketplace">All parts →</TextLink>}
            />
            <PartGrid label="Parts for sale now" twoRows>
              {forSale.cards.map((card) => (
                <PartCard key={card.id} part={card} isLoggedIn={false} viewerId={null} path="/" />
              ))}
            </PartGrid>
            <div className="flex justify-center">
              <ButtonLink href="/marketplace">See all parts</ButtonLink>
            </div>
          </section>
        ) : null}

        <section className="door__sec" aria-labelledby="door-behind">
          <Statement as="h2" size="l" id="door-behind">
            Every upgrade <strong>leaves a part behind.</strong>
          </Statement>
          <p className="door__line">
            You fit the new one. The old one is still good, and somebody with the same car may be looking for it.
          </p>
          <div className="door__lanes">
            <Panel aria-labelledby="door-selling" className="door__lane">
              <SectionLabel as="p" id="door-selling">
                Selling
              </SectionLabel>
              <Statement as="h3" size="s">
                List the part <strong>that came off.</strong>
              </Statement>
              <ul className="door__points">
                {importOn && <li>Listed it somewhere else? Paste the link and it&apos;s imported.</li>}
                <li>People who follow you are told when you list a part.</li>
                <li>Free to list, {FEE_PERCENT} when it sells.</li>
              </ul>
              <PayoutLine policy={payoutPolicy} />
              <div className="door__acts flex flex-wrap gap-2">
                <ButtonLink href={SELL_HREF} variant="live">
                  Sell my parts
                </ButtonLink>
                {importOn && (
                  <ButtonLink href={IMPORT_HREF} variant="ghost">
                    Import a listing
                  </ButtonLink>
                )}
              </div>
            </Panel>
            <Block as="section" aria-labelledby="door-buying" className="door__lane">
              <SectionLabel as="p" id="door-buying">
                Buying
              </SectionLabel>
              <Statement as="h3" size="s">
                Every order is covered <strong>by buyer protection.</strong>
              </Statement>
              <ul className="door__points">
                <li>Browse and search without an account.</li>
                <li>See the car a part came off, when the seller links it.</li>
                <li>Pay through DRVN. The seller isn&apos;t paid until it arrives.</li>
              </ul>
              {/* The lane's figure, as Selling has its own: the days to report
                  a problem. */}
              <div className="door__payout">
                <Readout value={DISPUTE_WINDOW_DAYS} digits={2} />
                <p>days from delivery to report a problem.</p>
              </div>
              <div className="door__acts flex flex-wrap gap-2">
                {/* This block's one black pill, as Selling has its white one. */}
                <ButtonLink href="/marketplace" variant="live">
                  Shop parts
                </ButtonLink>
                <ButtonLink href="/protection">How protection works</ButtonLink>
              </div>
            </Block>
          </div>
        </section>

        <section className="door__close" aria-labelledby="door-close">
          <Statement as="h2" size="l" id="door-close">
            Find the part <strong>your build is missing.</strong>
          </Statement>
          <div className="flex flex-wrap items-center gap-4">
            <ButtonLink href="/signup" variant="live">
              Join DRVN
            </ButtonLink>
            <TextLink href={ADD_CAR_HREF}>Add your car</TextLink>
          </div>
        </section>

        <Foot
          columns={footColumns(importOn)}
          left={`© ${new Date().getFullYear()} DRVN`}
          right={
            <span className="flex flex-wrap gap-4">
              <TextLink href="/terms">Terms</TextLink>
              <TextLink href="/privacy">Privacy</TextLink>
              <TextLink href="/copyright">Copyright</TextLink>
            </span>
          }
        />
      </PageFrame>
      {/* The phone's bar, signed out (PRD N-7): Marketplace, Sell, Join. The
          page sits outside the app shell, so it draws the bar itself. */}
      <BottomNav items={BOTTOM_NAV_PUBLIC.map(({ href, label, icon, primary }) => ({ href, label, icon, primary }))} />
    </div>
  );
}

/** The payout, from the owner's setting: a figure when it can be read, and
 *  words without one when it can't (a guessed number would be a promise). */
function PayoutLine({ policy }: { policy: PayoutHoldPolicy | null }) {
  if (!policy) return <p className="door__payout">You&apos;re paid once the part is delivered.</p>;
  const days = payoutHoldDaysFor(policy, null);
  return (
    <div className="door__gauge">
      <div className="door__payout">
        <Readout value={days} digits={2} />
        <p>
          {days === 1 ? "day" : "days"} after delivery
          {policy.mode === "claim_window" ? ", or once the shop's return window closes," : ","} you&apos;re paid.
        </p>
      </div>
      {/* Where that day stands in the buyer's window to report a problem:
          the needle on the payout day, the window's last day at the end. A
          claim-window payout waits on the shop, so it has no one day to
          point at. */}
      {policy.mode !== "claim_window" && days >= 0 && days <= DISPUTE_WINDOW_DAYS && (
        <div aria-hidden="true">
          <Ruler at={days / DISPUTE_WINDOW_DAYS} />
          <p className="door__scale">
            <span>Delivered</span>
            <span>Day {DISPUTE_WINDOW_DAYS}</span>
          </p>
        </div>
      )}
    </div>
  );
}

/** The footer's links: only pages that exist, and importing only while it is on. */
function footColumns(importOn: boolean): FootColumn[] {
  return [
    {
      label: "Marketplace",
      links: [
        { href: "/marketplace", label: "All parts" },
        { href: categoryHref({}, "performance"), label: "Performance" },
        { href: categoryHref({}, "wheels-tires"), label: "Wheels & Tires" },
        { href: categoryHref({}, "brakes-suspension"), label: "Brakes & Suspension" },
      ],
    },
    {
      label: "Selling",
      links: [
        { href: SELL_HREF, label: "List a part" },
        ...(importOn ? [{ href: IMPORT_HREF, label: "Import a listing" }] : []),
        { href: "/fees", label: "Fees" },
      ],
    },
    {
      label: "DRVN",
      links: [
        { href: "/protection", label: "Buyer protection" },
        { href: "/login", label: "Sign in" },
      ],
    },
  ];
}
