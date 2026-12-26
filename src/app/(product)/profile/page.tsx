import { Suspense } from "react";

import {
  Alert,
  ButtonLink,
  PageFrame,
  ProfileHeader,
  ShareButton,
  SkeletonCardGrid,
} from "@/components/ui";
import { profileBanner } from "@/lib/cars/banner";
import { ProfileBody } from "@/components/profile/profile-body";
import { firstName, headerLinks, memberSince, profileFacts } from "@/components/profile/helpers";
import { StoreFirstParts, StorePanel, forSaleCount } from "@/features/store/store-panel";
import { defaultProfileView, resolveProfileView } from "@/lib/profile-href";
import { loadProfileView } from "@/lib/profile-data";
import { parsePageParam } from "@/lib/page-param";
import { getPageClient, getViewer } from "@/lib/supabase/page-context";

import { ProfileEditor } from "./profile-editor";

export const metadata = { title: "Profile - DRVN" };

type ProfileLink = { label: string; url: string };

export default async function ProfilePage({
  searchParams,
}: {
  searchParams: Promise<{ listingsPage?: string; reviewsPage?: string; status?: string; view?: string }>;
}) {
  const {
    listingsPage: listingsPageParam,
    reviewsPage: reviewsPageParam,
    status: storeTab,
    view: viewParam,
  } = await searchParams;
  const supabase = await getPageClient();
  const user = await getViewer();

  // One parallel round: these were four steps in a row (profile → view →
  // banner cars → for-sale count), with the view itself seven deep.
  const [{ data: profile, error: profileError }, view, { data: bannerCars }, partsForSale] = await Promise.all([
    supabase.from("profiles").select("id, username, display_name, headline, location, country, links, avatar_url, profile_type, payouts_enabled, main_car_id, store_note, created_at, updated_at").eq("id", user!.id).single(),
    loadProfileView(supabase, user!.id, { publicOnly: false, reviewsPage: parsePageParam(reviewsPageParam) }),
    // Same banner the public page shows (P-1) — public cars only, so what you
    // see here is what a visitor sees.
    supabase
      .from("cars")
      .select("id, created_at, is_public, cover_image_url, cover_focal_x, cover_focal_y")
      .eq("owner_id", user!.id)
      .eq("is_public", true),
    forSaleCount(supabase, user!.id),
  ]);
  // Never draw the editor over a profile that didn't load (round 9, finding
  // 9): its fields would seed empty and Save would blank the profile.
  if (profileError || !profile) {
    return (
      <PageFrame className="pb-6">
        <Alert
          role="alert"
          title="Your profile didn't load"
          after={
            <ButtonLink variant="live" href="/profile">
              Try again
            </ButtonLink>
          }
        >
          This page couldn&apos;t read it just now, so it isn&apos;t open for editing. Your profile itself isn&apos;t
          affected.
        </Alert>
      </PageFrame>
    );
  }
  const banner = profileBanner(bannerCars ?? [], profile?.main_car_id ?? null);
  const name = profile?.display_name ?? "Your profile";
  const links = (Array.isArray(profile?.links) ? profile!.links : []) as ProfileLink[];
  const publicPath = `/u/${profile?.username}`;
  // Both profiles open the same way: a shop, or a member with parts and no
  // car, on Parts; everyone else on Overview.
  const defaultTab = defaultProfileView({ isShop: profile?.profile_type === "shop", carCount: view.vehicles.length, partsForSale: partsForSale ?? 0 });
  const openTab = resolveProfileView(viewParam) ?? defaultTab;

  return (
    <PageFrame className="pb-6">
      <ProfileHeader
        name={name}
        handle={`@${profile?.username}`}
        avatarUrl={profile?.avatar_url}
        details={[profile?.location, memberSince(profile?.created_at)]}
        tagline={profile?.headline}
        links={headerLinks(profile?.links)}
        carPhotoUrl={banner?.url}
        carPhotoFocal={banner?.focal}
        // Any car of theirs, private too: the grey block says they have one,
        // though a private car's photo is never shown (round 9, 20).
        hasCar={(bannerCars ?? []).length > 0 || view.vehicles.length > 0}
        action={
          <>
            <ProfileEditor
              userId={user!.id}
              profile={{
                display_name: profile?.display_name ?? "",
                headline: profile?.headline ?? "",
                location: profile?.location ?? "",
                country: profile?.country ?? null,
                store_note: profile?.store_note ?? null,
                avatar_url: profile?.avatar_url ?? null,
                links,
                revision: profile.updated_at,
              }}
            />
            {/* Small, so the three sit on one row on a phone, as drawn. */}
            <ShareButton url={publicPath} title={name} variant="default" size="s" />
            <ButtonLink href={publicPath} size="s">View public</ButtonLink>
          </>
        }
        facts={profileFacts(view)}
      />
      <ProfileBody
        /* A new tab from a link (?view=parts) remounts the tabs — see /u. */
        key={openTab}
        view={view}
        basePath="/profile"
        firstName={firstName(profile?.display_name, profile?.username)}
        savedHref="/saved"
        isOwner
        initialTab={openTab}
        defaultTab={defaultTab}
        storeNote={profile?.store_note}
        partsForSale={partsForSale}
        overviewParts={
          // A count that could not be read still tries the parts (see /u).
          partsForSale !== 0 ? (
            <Suspense fallback={<SkeletonCardGrid label="Loading parts" cards={4} />}>
              <StoreFirstParts supabase={supabase} sellerId={user!.id} isOwner viewerId={user!.id} path="/profile" />
            </Suspense>
          ) : null
        }
        partsPanel={
          /* P-6: your store here is your store there — the same panel the
             public profile mounts, with the owner's extra "Not live" tab. */
          <Suspense fallback={<SkeletonCardGrid label="Loading parts" cards={4} />}>
            <StorePanel
              supabase={supabase}
              sellerId={user!.id}
              isOwner
              viewerId={user!.id}
              basePath="/profile"
              tab={storeTab}
              page={parsePageParam(listingsPageParam)}
            />
          </Suspense>
        }
      />
    </PageFrame>
  );
}
