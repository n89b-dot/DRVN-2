import Link from "next/link";

import { CarHead } from "@/components/commerce";
import {
  Alert,
  ButtonLink,
  EmptyState,
  Foot,
  PageFrame,
  PageSub,
  SectionLabel,
  type SheetTab,
  SheetTabs,
  Statement,
  TextLink,
} from "@/components/ui";
import { countPartsForCars } from "@/lib/cars/part-count";
import { getPageClient as createClient, getViewer } from "@/lib/supabase/page-context";
import { requiredRead } from "@/lib/supabase/required-read";
import { readerTimeZone } from "@/lib/viewer-timezone-server";

import { AddCarForm } from "./add-car-form";
import { GarageCarCard } from "./garage-car-card";
import { loadGarageCars, measureGarageSheets, type GarageSheet } from "./garage-data";
import { GarageSwitcher } from "./garage-switcher";
import { GarageCarOverview, GarageCarParts } from "./focused-panels";
import { GalleryManager } from "./[id]/edit/gallery-manager";
import { ModsEditor } from "./[id]/edit/mods-editor";
import { liveBrandNames } from "@/lib/marketplace/live-brands";

export const metadata = { title: "Garage - DRVN" };

/**
 * The Garage (G-7, G-8). It opens on a card per car, main car first: what is
 * on it, how many parts are listed for it and the way to them, List a part
 * and Manage. `?car=<id>` opens one car to manage: its photo with its name
 * and actions beside it, then Overview, Mods, Parts and Media. An unknown id
 * (a stale link to a deleted car) and the old `?car=all` open the cards.
 */
export default async function GaragePage({
  searchParams,
}: {
  /** `deleted` is set by deleting a car, which lands here. */
  searchParams: Promise<{ car?: string; view?: string; add?: string; deleted?: string }>;
}) {
  const { car: carParam, view, deleted } = await searchParams;
  const supabase = await createClient();
  const user = await getViewer();

  const cars = await loadGarageCars(supabase, user!.id);
  const timeZone = await readerTimeZone();
  const focusedId = cars.find((c) => c.id === carParam)?.id;

  if (!focusedId) {
    // The cards: the cars measured, and each one's count of parts listed for
    // it, in one round. A count that fails drops its number, not the card.
    const [sheets, counts] = await Promise.all([
      measureGarageSheets(supabase, cars),
      countPartsForCars(supabase, user!.id, cars),
    ]);
    return (
      <PageFrame>
        {/* The same space under the top bar as the Marketplace's head. A
            grey label names the page; on a phone Add a car stands level with
            it, seen at once, and from 768px it follows the line under the
            statement, as drawn. */}
        <header className="mb-6 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 pt-4 md:mb-8 md:grid-cols-1">
          <SectionLabel as="p" className="col-start-1 row-start-1">Garage</SectionLabel>
          {/* G-1: one Add a car on the page. With no cars it is the empty
              state's own action instead. */}
          {sheets.length > 0 && (
            <div id="add-car" className="col-start-2 row-start-1 scroll-mt-24 md:col-start-1 md:row-start-4 md:mt-1">
              <AddCarForm />
            </div>
          )}
          <Statement size="m" className="col-span-2 md:col-span-1">
            Your cars, <strong>and the parts for them.</strong>
          </Statement>
          {/* With no cars the empty state says this, so it's said once. */}
          {sheets.length > 0 && (
            <PageSub keep className="col-span-2 max-w-[640px] md:col-span-1">
              Add the car you drive and DRVN shows you the parts listed for it.
            </PageSub>
          )}
        </header>

        {deleted && <Alert tone="ok" ico="✓" title="Car deleted" role="status" className="mb-4" />}

        {sheets.length > 0 ? (
          <ul className="garagecards" aria-label="Your cars">
            {sheets.map((sheet, i) => (
              <li key={sheet.id}>
                <GarageCarCard sheet={sheet} count={counts.get(sheet.id)} eager={i === 0} />
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState icon="garage" title="Your car goes here" hero action={<AddCarForm />}>
            Add the car you drive. Its photos, its mods and every part you sell off it live in one
            place, and DRVN shows you the parts listed for it.
          </EmptyState>
        )}

        <Foot left="DRVN — link a car to a part and buyers see where it came off" right={<Link href="/home">← Home</Link>} />
      </PageFrame>
    );
  }

  // One car to manage. Its mods and photos are edited here, in place: the
  // same editors the car's edit page mounts, given the same rows.
  // N65: the mod sheet's revision is read before the sheet itself, so it can
  // only be older than the lines the editor shows, never newer.
  const revision = requiredRead(await supabase.rpc("mod_sheet_revision", { p_car: focusedId }), "this car's mod list");
  const [sheets, imagesResult, modsResult] = await Promise.all([
    measureGarageSheets(supabase, cars),
    supabase.from("car_images").select("*").eq("car_id", focusedId).order("position"),
    supabase
      .from("mod_items")
      .select("*, linked_listing:listings!mod_items_linked_listing_id_fkey(status, reserved_until)")
      .eq("car_id", focusedId)
      .order("position"),
  ]);
  // RR-11: the editors below are mounted with these rows, and the mod
  // editor's save replaces the car's whole list. A failed read must never
  // reach them as an empty list.
  const images = requiredRead(imagesResult, "this car's photos");
  const mods = requiredRead(modsResult, "this car's mod list");
  const focused = sheets.find((s) => s.id === focusedId)!;

  const tabs: SheetTab[] = [
    {
      key: "overview",
      label: "Overview",
      panel: <GarageCarOverview sheet={focused} mods={mods ?? []} viewerId={user!.id} />,
    },
    {
      key: "mods",
      label: "Mods",
      panel: (
        <div className="mt-6">
          <ModsEditor carId={focused.id} carMake={focused.make} initialMods={mods ?? []} initialRevision={revision ?? ""} timeZone={timeZone} brands={await liveBrandNames()} />
        </div>
      ),
    },
    { key: "parts", label: "Parts", panel: <GarageCarParts sheet={focused} /> },
    {
      key: "media",
      label: "Media",
      panel: (
        <div className="mt-6 grid gap-4">
          <GalleryManager
            carId={focused.id}
            userId={user!.id}
            images={images ?? []}
            coverImageUrl={focused.cover_image_url}
            coverFocal={focused.cover_focal}
          />
          {/* Details and deleting the car stay on its edit page: they are
              occasional, and this view is for what changes week to week. */}
          <TextLink href={`/garage/${focused.id}/edit`} className="justify-self-start">
            Car details and more →
          </TextLink>
        </div>
      ),
    },
  ];

  return (
    <PageFrame>
      <GarageSwitcher sheets={sheets} currentCarId={focused.id} />
      <ManageHead sheet={focused} />
      <div className="mt-8">
        <SheetTabs tabs={tabs} initialTab={view} label="Car sections" />
      </div>
      <Foot left="DRVN — link a car to a part and buyers see where it came off" right={<Link href="/garage">← All cars</Link>} />
    </PageFrame>
  );
}

/** G-8: the car's photo with nothing on it, and its name and actions beside it. */
function ManageHead({ sheet }: { sheet: GarageSheet }) {
  return (
    <CarHead
      className="mt-6"
      car={sheet}
      label={sheet.is_public ? "Your car" : "Your car · its page is private"}
      color={sheet.color}
      tags={sheet.tags}
      actions={
        <>
          <ButtonLink variant="live" href={`/sell?car=${sheet.id}`}>
            List a part off it
          </ButtonLink>
          <ButtonLink href={`/garage/${sheet.id}/edit`}>Edit the car</ButtonLink>
          {sheet.is_public && <ButtonLink href={`/cars/${sheet.slug}`}>View the car&apos;s page →</ButtonLink>}
        </>
      }
      facts={[
        { n: sheet.mods, label: sheet.mods === 1 ? "mod on it" : "mods on it" },
        { n: sheet.partsLive, label: "for sale" },
        { n: sheet.photos, label: sheet.photos === 1 ? "photo" : "photos" },
      ]}
    />
  );
}
