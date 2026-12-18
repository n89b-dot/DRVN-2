import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { CarHead, PartCard, PartGrid } from "@/components/commerce";
import {
  Block,
  ButtonLink,
  Foot,
  PageFrame,
  TextLink,
  TileHead,
  Breadcrumb,
  type LineFact,
} from "@/components/ui";
import { firstName } from "@/components/profile/helpers";
import { AskAgentButton } from "@/features/agent/ask-agent-button";
import { showAskAgent } from "@/lib/agent/show-ask";
import { LikeButton, SaveButton } from "@/features/social/buttons";
import { ReportButton } from "@/features/moderation/report-button";
import { formatPrice } from "@/lib/payments/fee";
import { getPublicPageClient as createClient, getViewer } from "@/lib/supabase/page-context";

import { CarTabs, type ModLine } from "./car-tabs";
import { reportError } from "@/lib/monitoring";
import { listingHref, shoppingReturn } from "@/lib/marketplace/state";
import { hydrateListingCards, withViewerMarks } from "@/lib/marketplace/query";
import { profileHref } from "@/lib/profile-href";
import { carTitle } from "@/lib/vehicles/label";
import { fetchModProvenance } from "@/lib/mods/provenance";
import { CAR_COLUMNS } from "@/lib/cars/columns";

/** A view the page no longer has (the old Activity tab, say) falls back to
 *  the build. The keys stay as they were, so old links open the right tab:
 *  `build` is On the car, `forsale` is Parts off it, `gallery` is Photos. */
const TAB_KEYS = ["build", "forsale", "gallery"];

/** The build panel absorbed the old About and The-build sections. */
const TAB_ALIASES: Record<string, string> = { about: "build", mods: "build", parts: "forsale" };

function resolveView(value: string | undefined): string | undefined {
  if (!value) return undefined;
  const resolved = TAB_ALIASES[value] ?? value;
  return TAB_KEYS.includes(resolved) ? resolved : undefined;
}

/**
 * Per-car metadata. Build pages are the most-shared surface in the product and
 * previously inherited the site-wide title, so every link unfurled identically.
 * The canonical drops `?view=`, so tab variants don't split the SEO signal.
 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const supabase = await createClient();
  const { data: car } = await supabase
    .from("cars")
    .select("make, model, year, about, cover_image_url, is_public")
    .eq("slug", slug)
    .maybeSingle();

  if (!car) return { title: "Car not found - DRVN" };

  const title = carTitle(car);
  const description =
    car.about?.slice(0, 155) ??
    `${title} on DRVN — the full build, and the parts for sale off it.`;

  return {
    title: `${title} - DRVN`,
    description,
    alternates: { canonical: `/cars/${slug}` },
    robots: car.is_public ? undefined : { index: false, follow: false },
    // No `images` here: the designed share card (§AB) comes from the
    // opengraph-image.tsx file convention in this segment, which an explicit
    // images array would override with the bare cover photo.
    openGraph: {
      title: `${title} on DRVN`,
      description,
      url: `/cars/${slug}`,
      type: "article",
    },
    twitter: {
      card: "summary_large_image",
      title: `${title} on DRVN`,
      description,
    },
  };
}

export default async function CarPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ view?: string; fromListing?: string; from?: string; action?: string }>;
}) {
  const { slug } = await params;
  const { view, fromListing, from, action } = await searchParams;
  const returnTo = shoppingReturn(from);
  const returnListing = typeof fromListing === "string" && /^[\da-f-]{36}$/i.test(fromListing) ? listingHref(fromListing, returnTo ?? undefined) : null;
  const supabase = await createClient();

  const { data: car, error: carError } = await supabase
    .from("cars")
    .select(CAR_COLUMNS)
    .eq("slug", slug)
    .maybeSingle();

  if (carError) {
    reportError("[cars] failed to load car", { slug, carError });
    throw new Error("Could not load this build");
  }
  if (!car) notFound();

  const user = await getViewer();
  const isOwner = user?.id === car.owner_id;
  const [{ data: owner }, imagesRead, modsRead, releasedRead, save, like] =
    await Promise.all([
      supabase
        .from("profiles")
        .select("username, display_name, avatar_url")
        .eq("id", car.owner_id)
        .maybeSingle(),
      supabase
        .from("car_images")
        .select("id, url, alt, position")
        .eq("car_id", car.id)
        .order("position"),
      supabase.from("mod_items").select("*").eq("car_id", car.id).order("position"),
      // What came off it and is for sale or sold (W-9), as the Marketplace's
      // cards. Reserved is still for sale here, as it is in the garage's
      // count: a part with a buyer part-way through didn't vanish.
      supabase
        .from("listings")
        .select("id, title, description, created_at, price_cents, shipping_cents, shipping_mode, allows_collection, condition, location, source_car_id, part_number, brand, part_miles, part_miles_unit, seller_id, status")
        .eq("source_car_id", car.id)
        .in("status", ["active", "reserved", "sold"])
        .order("created_at", { ascending: false })
        .limit(50),
      // The viewer's Save and Like on this car. A failed read shows them
      // off (fails closed) and is reported, as on the part page.
      user && !isOwner ? supabase.from("saves").select("target_id").eq("user_id", user.id).eq("target_type", "car").eq("target_id", car.id).maybeSingle() : Promise.resolve({ data: null, error: null }),
      user && !isOwner ? supabase.from("likes").select("target_id").eq("user_id", user.id).eq("target_type", "car").eq("target_id", car.id).maybeSingle() : Promise.resolve({ data: null, error: null }),
    ]);
  // A failed read is said on its tab, with Try again, never drawn as an
  // empty car (round 9, finding 20).
  const { data: images } = imagesRead;
  const { data: mods } = modsRead;
  const { data: released } = releasedRead;
  const unread = { photos: Boolean(imagesRead.error), mods: Boolean(modsRead.error), parts: Boolean(modsRead.error || releasedRead.error) };
  if (unread.photos || unread.parts) {
    reportError("[cars] car page read failed", { slug, images: imagesRead.error, mods: modsRead.error, listings: releasedRead.error });
  }
  if (save.error) reportError("[cars] saved mark failed", save.error);
  if (like.error) reportError("[cars] liked mark failed", like.error);

  const linkedListingIds = (mods ?? []).map(m => m.linked_listing_id).filter((id): id is string => Boolean(id));
  const [{ data: linkedListings }, parts, provenance] = await Promise.all([
    linkedListingIds.length ? supabase.from("listings").select("id, price_cents, status").in("id", linkedListingIds) : Promise.resolve({ data: [] }),
    hydrateListingCards(supabase, released ?? []).then((cards) => withViewerMarks(supabase, user?.id, cards, "car page")),
    // C-1: "Bought on DRVN · off {car}", read back from the frozen purchase
    // record so a source build that has since gone private stops being
    // named. Needs only the mod rows, so it rides this round.
    fetchModProvenance(
      supabase,
      (mods ?? []).flatMap((m) => (m.source_order_item_id ? [m.source_order_item_id] : []))
    ),
  ]);

  // A-2. Removal is a state: what is on the car is On the car; what came off
  // it is in Parts off it, listed or not.
  const fittedMods = (mods ?? []).filter((m) => m.status === "installed");
  const removedMods = (mods ?? []).filter((m) => m.status === "removed");

  const groupOrder = ["Performance", "Suspension", "Brakes", "Wheels & Tires", "Exterior", "Interior", "Other"];
  const grouped = new Map<string, typeof fittedMods>();
  for (const mod of fittedMods) {
    const list = grouped.get(mod.group_label) ?? [];
    list.push(mod);
    grouped.set(mod.group_label, list);
  }
  const listingForMod = (modListingId: string | null) => {
    if (!modListingId) return null;
    const found = (linkedListings ?? []).find((l) => l.id === modListingId);
    if (!found) return null;
    return { id: found.id, price: formatPrice(found.price_cents), status: found.status };
  };
  const line = (m: (typeof fittedMods)[number]): ModLine => ({
    id: m.id,
    brand: m.brand,
    product: m.product,
    raw: m.raw_text,
    listing: listingForMod(m.linked_listing_id),
    bought: (m.source_order_item_id ? provenance.get(m.source_order_item_id) : undefined) ?? null,
    productUrl: m.product_url,
    imageUrl: m.image_url,
    sourceDomain: m.source_domain,
  });

  const modGroups = [...grouped.entries()]
    .sort((a, b) => {
      const ai = groupOrder.indexOf(a[0]);
      const bi = groupOrder.indexOf(b[0]);
      return (ai === -1 ? 99 : ai) - (bi === -1 ? 99 : bi);
    })
    .map(([label, items]) => ({ label, items: items.map(line) }));
  // Taken off and not listed: a part that came off with no listing a buyer
  // can see. One that is for sale or sold is drawn as its card instead.
  const shownListings = new Set(parts.map((p) => p.id));
  const takenOff: ModLine[] = removedMods
    .filter((m) => !m.linked_listing_id || !shownListings.has(m.linked_listing_id))
    .map(line);

  // Every card here came off this car, so none says which car it came off.
  const cards = parts.map((p) => ({ ...p, source_car_name: null, source_car_slug: null }));
  const forSale = cards.filter((p) => !p.status_flag || p.status_flag === "reserved");
  const sold = cards.filter((p) => p.status_flag === "sold");
  const gallery = (images ?? []).map((i) => ({ url: i.url, alt: i.alt }));

  const ownerName = owner?.display_name ?? (owner?.username ? `@${owner.username}` : "");
  const title = carTitle(car);
  const path = `/cars/${car.slug}`;
  // One "Ask your agent" on the car, in its head (6.4: one per list or object).
  const agentChat = isOwner && (await showAskAgent(user?.id));
  // W-9: what is on it, what is for sale off it, its photos. Zeros are left
  // out.
  const facts: LineFact[] = [
    { n: fittedMods.length, label: fittedMods.length === 1 ? "mod on it" : "mods on it" },
    { n: forSale.length, label: forSale.length === 1 ? "part off it for sale" : "parts off it for sale" },
    { n: gallery.length, label: gallery.length === 1 ? "photo" : "photos" },
  ];

  return (
    <PageFrame>
      {returnListing && <Breadcrumb label="Return to part" back crumbs={[{ href: returnListing, label: "Back to the part" }]} />}
      {/* W-9: the car beside its photo. Others can Save and Like it; a car is
          never followed (P-10): its builder is, through the link to them. */}
      <CarHead
        className="mb-8 pt-4"
        car={{ ...car, cover_focal: { x: car.cover_focal_x, y: car.cover_focal_y } }}
        label={isOwner ? "Your car" : owner ? undefined : "A member's car"}
        by={!isOwner && owner?.username ? { name: ownerName, href: profileHref(owner.username), avatarUrl: owner.avatar_url } : undefined}
        color={car.color}
        tags={car.tags}
        facts={facts}
        actions={
          isOwner ? (
            <>
              {/* The next thing to do with your own car, then the Garage's
                  view of it: the same place the Garage card's Manage opens. */}
              <ButtonLink variant="live" href={`/sell?car=${car.id}`}>List a part off it</ButtonLink>
              <ButtonLink href={`/garage?car=${car.id}`}>Manage</ButtonLink>
              {/* "Update my build" and parts for this car, from the agent (A3c). */}
              {agentChat && <AskAgentButton about={{ kind: "car", id: car.id }} />}
            </>
          ) : (
            // Like and Save as the part page draws them: two grey circles.
            <>
              <LikeButton targetType="car" targetId={car.id} itemLabel={title} path={path} initialLiked={Boolean(like.data)} isLoggedIn={Boolean(user)} resumeLike={action === "like"} variant="round" />
              <SaveButton targetType="car" targetId={car.id} itemLabel={title} path={path} initialSaved={Boolean(save.data)} isLoggedIn={Boolean(user)} resumeSave={action === "save"} variant="round" />
            </>
          )
        }
      />

      <CarTabs
        about={car.about}
        gallery={gallery}
        modGroups={modGroups}
        takenOff={takenOff}
        forSale={forSale.length ? (
          <PartGrid label="For sale">
            {forSale.map((part) => <PartCard key={part.id} part={part} isLoggedIn={Boolean(user)} viewerId={user?.id ?? null} path={path} />)}
          </PartGrid>
        ) : null}
        sold={sold.length ? (
          <PartGrid label="Sold">
            {sold.map((part) => <PartCard key={part.id} part={part} isLoggedIn={Boolean(user)} viewerId={user?.id ?? null} path={path} />)}
          </PartGrid>
        ) : null}
        carTitle={title}
        carId={car.id}
        isOwner={isOwner}
        initialTab={resolveView(view)}
        path={path}
        unread={unread}
      />

      {/* N53: anyone but the owner can flag a car's details, words or
          photos; and the builder's shop is one tap away. The owner gets the
          way back to their Garage instead. */}
      {isOwner ? (
        <div className="mt-10 flex justify-end">
          <TextLink tone="quiet" href="/garage">Your garage →</TextLink>
        </div>
      ) : (
        <div className="mt-10 flex flex-wrap items-center justify-between gap-4">
          <ReportButton subjectType="car" subjectId={car.id} subjectLabel="this car" triggerLabel="Report this car" isLoggedIn={Boolean(user)} />
          {owner?.username && <TextLink tone="quiet" href={profileHref(owner.username, "parts")}>{firstName(owner.display_name, owner.username)}&apos;s shop →</TextLink>}
        </div>
      )}

      {/* The page people land on from a shared link — the moment to say the
          visitor's own car could have one. Signed-out viewers only. */}
      {!user && (
        <Block as="section" className="mt-10">
          <TileHead label="Your car deserves a page like this" />
          <p className="max-w-[56ch] text-body text-ink-3">
            Put your car on DRVN: its mods, and every part you sell off it — with the car
            attached.
          </p>
          <div className="mt-4">
            <ButtonLink href="/signup?next=%2Fgarage" variant="live">
              Add your car
            </ButtonLink>
          </div>
        </Block>
      )}

      <Foot
        left="DRVN — a car's page"
        right={<Link href="/marketplace">Browse parts →</Link>}
      />
    </PageFrame>
  );
}
