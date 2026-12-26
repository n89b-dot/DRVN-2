import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import { Suspense, cache } from "react";

import Link from "next/link";

import {
  Badge,
  ButtonLink,
  Foot,
  PageFrame,
  ProfileHeader,
  ShareButton,
  SkeletonCardGrid,
} from "@/components/ui";
import { ProfileBody } from "@/components/profile/profile-body";
import { canonicalProfilePath } from "@/lib/username";
import { firstName, headerLinks, memberSince, profileFacts } from "@/components/profile/helpers";
import { FollowButton } from "@/features/social/buttons";
import { ReportButton } from "@/features/moderation/report-button";
import { BlockButton } from "@/features/social/block-button";
import { loadProfileView } from "@/lib/profile-data";
import { parsePageParam } from "@/lib/page-param";
import { getPublicPageClient as createClient, getViewer } from "@/lib/supabase/page-context";
import { reportError } from "@/lib/monitoring";
import { StoreFirstParts, StorePanel, forSaleCount } from "@/features/store/store-panel";
import { profileBanner } from "@/lib/cars/banner";
import { defaultProfileView, resolveProfileView } from "@/lib/profile-href";

/** One profile read per request, shared by the metadata and the page (they
 *  each used to fetch it). React's cache is per render, never cross-user. */
const loadProfileByUsername = cache(async (username: string) => {
  const supabase = await createClient();
  return supabase
    .from("profiles")
    .select("id, username, display_name, headline, location, links, avatar_url, profile_type, payouts_enabled, main_car_id, store_note, created_at, updated_at")
    .eq("username", username)
    .maybeSingle();
});

export async function generateMetadata({
  params,
}: {
  params: Promise<{ username: string }>;
}): Promise<Metadata> {
  const { username } = await params;
  const { data: profile } = await loadProfileByUsername(username);

  if (!profile) return { title: "Profile not found - DRVN" };

  const name = profile.display_name ?? `@${profile.username}`;
  const description =
    profile.headline ??
    `${name} on DRVN — their cars, their builds, and the parts they have for sale.`;

  return {
    title: `${name} (@${profile.username}) - DRVN`,
    description,
    alternates: { canonical: `/u/${profile.username}` },
    openGraph: {
      title: `${name} on DRVN`,
      description,
      url: `/u/${profile.username}`,
      type: "profile",
      // The image is this segment's opengraph-image.tsx (Tuner 7.3e).
    },
    twitter: { card: "summary_large_image", title: `${name} on DRVN`, description },
  };
}

export default async function PublicProfilePage({
  params,
  searchParams,
}: {
  params: Promise<{ username: string }>;
  /** `action`: what a visitor signed in to finish here (follow, report). */
  searchParams: Promise<{ view?: string; tab?: string; listingsPage?: string; reviewsPage?: string; status?: string; action?: string }>;
}) {
  const { username } = await params;
  const {
    view: viewParam,
    tab: legacyTabParam,
    listingsPage: listingsPageParam,
    reviewsPage: reviewsPageParam,
    status: storeTab,
    action,
  } = await searchParams;
  // N38 (OS-W34): handles are lowercase, and old mixed-case ones were
  // lowercased, so a link written as /u/Neil lands on /u/neil.
  const canonical = canonicalProfilePath(username, {
    view: viewParam, tab: legacyTabParam, listingsPage: listingsPageParam,
    reviewsPage: reviewsPageParam, status: storeTab,
  });
  if (canonical) permanentRedirect(canonical);
  const listingsPage = parsePageParam(listingsPageParam);
  const reviewsPage = parsePageParam(reviewsPageParam);
  // `view` is the key; `?tab=` is a legacy alias read only without it — the
  // listing page's seller link used it, and those links are out there.
  // Old tab names (?view=forsale) still resolve too — see profile-href. A
  // link to the removed Updates tab resolves to nothing and gets the default.
  const requestedTab = resolveProfileView(viewParam, legacyTabParam);
  const supabase = await createClient();

  const [{ data: profile, error }, user] = await Promise.all([loadProfileByUsername(username), getViewer()]);

  if (error) {
    reportError("[profile] failed to load", { username, error });
    throw new Error("Could not load this profile");
  }
  if (!profile) notFound();

  // Everything else needs only the profile id, so it goes out together —
  // these were five more steps in a row after the profile view.
  const isShop = profile.profile_type === "shop";
  const [followRes, view, partsForSale, { data: bannerCars }, { data: shopProfile }] = await Promise.all([
    user
      ? supabase
          .from("follows")
          .select("target_id")
          .eq("follower_id", user.id)
          .eq("target_type", "profile")
          .eq("target_id", profile.id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    loadProfileView(supabase, profile.id, { publicOnly: true, reviewsPage }),
    // How many parts are for sale: whether Overview has a For sale section,
    // its "All parts →", and which tab a member with no car opens on. Null
    // when it could not be counted.
    forSaleCount(supabase, profile.id),
    // P-1: the banner is a car's cover, borrowed — never a separate upload.
    supabase
      .from("cars")
      .select("id, created_at, is_public, cover_image_url, cover_focal_x, cover_focal_y")
      .eq("owner_id", profile.id)
      .eq("is_public", true),
    // Shop context (0056): same account, storefront emphasis — a shop opens
    // on For Sale, and the verified badge is admin-granted state, never
    // self-declaration.
    isShop
      ? supabase
          .from("shop_profiles")
          .select("verification_status, returns_accepted, return_window_days")
          .eq("profile_id", profile.id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
  ]);
  const isFollowing = Boolean(followRes.data);
  // P-6. The store runs its own query: it shows SOLD parts, which the
  // marketplace never does, and the allowed statuses come from who is
  // looking rather than from the URL.
  const isOwner = user?.id === profile.id;
  // §36: a shop is storefront-first and opens on its parts. So does a member
  // with parts for sale and no car to lead with. Everyone else: Overview.
  const defaultTab = defaultProfileView({ isShop, carCount: view.vehicles.length, partsForSale: partsForSale ?? 0 });
  const openTab = requestedTab ?? defaultTab;
  const banner = profileBanner(bannerCars ?? [], profile.main_car_id);

  const name = profile.display_name ?? `@${profile.username}`;
  const first = firstName(profile.display_name, profile.username);
  const verifiedShop = shopProfile?.verification_status === "verified";
  const path = `/u/${profile.username}`;

  return (
    <PageFrame className="pb-6">
      <ProfileHeader
        name={name}
        handle={`@${profile.username}`}
        avatarUrl={profile.avatar_url}
        details={[
          isShop ? "Shop" : null,
          profile.location,
          memberSince(profile.created_at),
          isShop && shopProfile?.returns_accepted ? `${shopProfile.return_window_days}-day returns` : null,
        ]}
        /* A shop's Verified badge is granted by DRVN, never claimed (0056). */
        badge={verifiedShop ? <Badge tone="ok">Verified shop</Badge> : undefined}
        tagline={profile.headline}
        links={headerLinks(profile.links)}
        carPhotoUrl={banner?.url}
        carPhotoFocal={banner?.focal}
        hasCar={(bannerCars ?? []).length > 0}
        /* P-2: Follow and Share. The Parts tab is the shop, so there is no
           Store button beside them; and no Message button, a ruling. */
        action={
          isOwner ? (
            <>
              <ButtonLink href="/profile">Edit profile</ButtonLink>
              <ShareButton url={path} title={name} variant="default" />
            </>
          ) : (
            <>
              <FollowButton
                primary
                targetType="profile"
                targetId={profile.id}
                path={path}
                initialFollowing={isFollowing}
                isLoggedIn={Boolean(user)}
                resumeFollow={action === "follow"}
              />
              <ShareButton url={path} title={name} variant="default" />
            </>
          )
        }
        hint={isOwner || isFollowing ? undefined : `Follow ${first} and their new parts show up on your Home.`}
        facts={profileFacts(view)}
      />
      <ProfileBody
        /* Remount on a server-side tab change (a link to ?view=parts): the
           tabs hold their own state. */
        key={openTab}
        view={view}
        initialTab={openTab}
        defaultTab={defaultTab}
        basePath={path}
        firstName={first}
        /* P-3: the owner also sees Saved — only theirs, never a visitor's. */
        savedHref={isOwner ? "/saved" : undefined}
        isOwner={isOwner}
        storeNote={profile.store_note}
        partsForSale={partsForSale}
        overviewParts={
          // A count that could not be read still tries the parts: they say
          // themselves if they can't load.
          partsForSale !== 0 ? (
            <Suspense fallback={<SkeletonCardGrid label="Loading parts" cards={4} />}>
              <StoreFirstParts supabase={supabase} sellerId={profile.id} isOwner={isOwner} viewerId={user?.id ?? null} path={path} />
            </Suspense>
          ) : null
        }
        partsPanel={
          // Streams in after the page: the store runs its own two queries.
          <Suspense fallback={<SkeletonCardGrid label="Loading parts" cards={4} />}>
            <StorePanel
              supabase={supabase}
              sellerId={profile.id}
              isOwner={isOwner}
              viewerId={user?.id ?? null}
              basePath={path}
              tab={storeTab}
              page={listingsPage}
            />
          </Suspense>
        }
      />
      {!isOwner && (
        <div className="mt-10 flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-4">
            <ReportButton
              subjectType="user"
              subjectId={profile.id}
              subjectLabel={`@${profile.username}`}
              triggerLabel="Report this member"
              isLoggedIn={Boolean(user)}
              path={path}
              resume={action === "report"}
            />
            {/* N54: private; they aren't told. */}
            {user && <BlockButton memberId={profile.id} memberName={`@${profile.username}`} />}
          </div>
        </div>
      )}
      <Foot left="DRVN — a member's profile" right={<Link href="/marketplace">Browse all parts →</Link>} />
    </PageFrame>
  );
}
