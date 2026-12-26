import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { CarHead, StatusChip } from "@/components/commerce";
import { Alert, Block, Breadcrumb, Deck, Foot, PageFrame, PageHead, TextLink } from "@/components/ui";
import { getPageClient, getViewer } from "@/lib/supabase/page-context";
import { requiredRead } from "@/lib/supabase/required-read";
import { readerTimeZone } from "@/lib/viewer-timezone-server";

import { CarEditor } from "./car-editor";
import { GalleryManager } from "./gallery-manager";
import { DangerZone } from "./danger-zone";
import { CAR_COLUMNS } from "@/lib/cars/columns";
import { carTitle } from "@/lib/vehicles/label";
import type { BuildDraft, BuildList } from "@/features/agent/build-change";
import type { TurnCard } from "@/lib/ai/run";
import { liveBrandNames } from "@/lib/marketplace/live-brands";

export const metadata = { title: "Manage car - DRVN" };

export default async function CarEditPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  /** `change`: an agent's "Update my build" draft to open filled in (A3c Edit). */
  searchParams: Promise<{ change?: string }>;
}) {
  const { id } = await params;
  const { change } = await searchParams;
  const supabase = await getPageClient();
  const user = await getViewer();
  if (!user) redirect("/login");
  const timeZone = await readerTimeZone();

  // RR-11: a failed read is a failed page, not "no such car" and not an
  // empty editor — the mod editor's save replaces the whole list.
  const carRow = requiredRead(
    await supabase.from("cars").select(CAR_COLUMNS).eq("id", id).eq("owner_id", user.id).maybeSingle(),
    "this car"
  );

  if (!carRow) notFound();
  // The VIN is the owner's alone (20261004160000): read through the one
  // function that returns it only to them.
  const { data: vin, error: vinError } = await supabase.rpc("my_car_vin", { p_car: id });
  if (vinError) throw new Error("Couldn't load this car's VIN.");
  const car = { ...carRow, vin: vin ?? null };
  // N53: an admin's hold on this build (only its owner can read it).
  const { data: hold } = await supabase
    .from("car_moderation_holds")
    .select("reason")
    .eq("car_id", id)
    .maybeSingle();

  // N65: the sheet revision is read before the sheet itself, so it can only
  // be older than what the editor shows (a save is then refused and the
  // member reloads), never newer (which would let this tab erase lines it
  // never loaded).
  const { data: modRevision, error: revisionError } = await supabase.rpc("mod_sheet_revision", { p_car: id });
  if (revisionError || !modRevision) throw new Error("Couldn't load this build sheet.");

  const [imagesResult, modsResult, profileResult] =
    await Promise.all([
      supabase.from("car_images").select("*").eq("car_id", id).order("position"),
      supabase
        .from("mod_items")
        .select("*, linked_listing:listings!mod_items_linked_listing_id_fkey(status, reserved_until)")
        .eq("car_id", id)
        .order("position"),
      supabase.from("profiles").select("main_car_id").eq("id", user.id).maybeSingle(),
    ]);
  // The draft is read from the member's own chat, so only their agent's
  // cards open here, and only for this car.
  let draft: BuildDraft | BuildList | null = null;
  if (change && /^[0-9a-f-]{36}$/i.test(change)) {
    const { data: messages } = await supabase
      .from("agent_messages")
      .select("cards")
      .eq("owner_id", user.id)
      .contains("cards", JSON.stringify([{ id: change }]))
      .limit(1);
    const card = ((messages?.[0]?.cards ?? []) as TurnCard[]).find(
      (c): c is BuildDraft | BuildList => (c.kind === "build_change" || c.kind === "build_list") && c.id === change,
    );
    draft = card && card.car === id ? card : null;
  }
  const images = requiredRead(imagesResult, "this car's photos");
  const mods = requiredRead(modsResult, "this car's mod list");
  const profile = requiredRead(profileResult, "your profile");

  const isMain = profile?.main_car_id === car.id;

  return (
    <PageFrame>
      <Breadcrumb label="Back to the garage" crumbs={[{ href: "/garage", label: "Garage" }]} here="manage" />
      <PageHead task title="Manage" />

      {/* N53: an admin hid this car. It stays private, and the Public switch
          can't be moved, until DRVN lifts the hold. */}
      {hold && (
        <Alert tone="live" ico="!" title="DRVN has hidden this car" className="mb-4">
          Only you can see it, and it can&apos;t be made public while it&apos;s hidden. Reason: {hold.reason}
        </Alert>
      )}

      <Deck>
        <Block as="section" aria-label="This car">
          <CarHead
            compact
            titleAs="h2"
            car={{ ...car, cover_focal: { x: car.cover_focal_x, y: car.cover_focal_y } }}
            actions={
              <span className="grid gap-2">
                <span className="flex flex-wrap gap-x-4 gap-y-1">
                  {hold ? (
                    <StatusChip tone="danger">Hidden by DRVN</StatusChip>
                  ) : car.is_public ? (
                    <StatusChip tone="ok">Public</StatusChip>
                  ) : (
                    <StatusChip tone="quiet">Only you can see it</StatusChip>
                  )}
                  {isMain && <StatusChip tone="quiet">Your main car</StatusChip>}
                </span>
                <TextLink href={`/cars/${car.slug}`}>View its page →</TextLink>
              </span>
            }
          />
        </Block>
        <CarEditor
          details={{ car, isMain, held: Boolean(hold) }}
          mods={{ carId: car.id, carMake: car.make, initialMods: mods ?? [], initialRevision: modRevision, draft, timeZone, brands: await liveBrandNames() }}
        />
        <GalleryManager
          carId={car.id}
          userId={user.id}
          images={images ?? []}
          coverImageUrl={car.cover_image_url}
          coverFocal={{ x: car.cover_focal_x, y: car.cover_focal_y }}
        />
        <DangerZone carId={car.id} carTitle={carTitle(car)} />
      </Deck>
      <Foot left="DRVN — your garage" right={<Link href="/garage">← Garage</Link>} />
    </PageFrame>
  );
}
