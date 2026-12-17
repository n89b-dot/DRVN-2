"use client";

import { useState } from "react";

import type { ReactNode } from "react";
import {
  Alert,
  Badge,
  Block,
  ButtonLink,
  EmptyState,
  type GalleryImage,
  GalleryLightbox,
  ObjectRow,
  RowList,
  SectionLabel,
  type SheetTab,
  SheetTabs,
  TextLink,
  TileHead,
  VehicleGallery,
} from "@/components/ui";

export type ModLine = {
  id: string;
  brand: string | null;
  product: string | null;
  raw: string | null;
  /** Set when this part has been listed for sale off this car. */
  listing: { id: string; price: string; status: string } | null;
  /** Where the owner pasted this part from, and the thumbnail that came with
   *  it (L-3). A row that has them reads as an object rather than a ruled
   *  line — it has a picture and somewhere to go. */
  productUrl?: string | null;
  imageUrl?: string | null;
  sourceDomain?: string | null;
  /** Set when this part came from a DRVN purchase (C-1). */
  bought?: { bought: true; sourceCar: { title: string; slug: string } | null } | null;
};
type ModGroup = { label: string; items: ModLine[] };

function money(value: string) {
  return value;
}

/**
 * One line of what is on the car (or came off it), as an object row: the
 * brand in bold and the rest of its name, then a dim line with where it was
 * bought or the shop it came from, and its state at the end.
 *
 * `plate` is decided per list: when any line has a photo every line gets a
 * plate (the empty ones draw the no-photo block), so the names align.
 */
function ModRow({
  mod,
  carId,
  isOwner,
  off = false,
  plate = false,
}: {
  mod: ModLine;
  carId: string;
  isOwner: boolean;
  off?: boolean;
  plate?: boolean;
}) {
  // The brand in the name's weight, then the rest in the body's; a line
  // typed as one phrase is drawn as typed.
  const name =
    mod.brand || mod.product ? (
      <>
        {mod.brand}
        {mod.brand && mod.product ? " " : null}
        {mod.product ? <span className={mod.brand ? "font-normal" : undefined}>{mod.product}</span> : null}
      </>
    ) : (
      mod.raw || "Component"
    );
  // The line a buyer reads back on their own build sheet. A private source
  // build is not named at all — same rule as every other source-car mention.
  const source = mod.bought ? (
    <>
      Bought on DRVN
      {mod.bought.sourceCar && (
        <>
          {" · off "}
          <TextLink href={`/cars/${mod.bought.sourceCar.slug}`}>
            {mod.bought.sourceCar.title}
          </TextLink>
        </>
      )}
    </>
  ) : mod.productUrl ? (
    <TextLink href={mod.productUrl} external nofollow>
      {mod.sourceDomain ?? "View the product"} →
    </TextLink>
  ) : null;
  return (
    <ObjectRow
      className={off ? "[&_img]:opacity-60" : undefined}
      media={plate ? { src: mod.imageUrl ?? undefined, alt: "" } : undefined}
      title={name}
      meta={source ?? undefined}
      actions={<ModState mod={mod} carId={carId} isOwner={isOwner} off={off} />}
    />
  );
}

/**
 * A build line's trailing state: its listing's real state, or the owner's way
 * to make one. Only an active listing says "For sale" — a draft, a reserved
 * part or a paused one used to claim it too. Drafts, paused and archived
 * listings are the owner's business, so visitors see nothing for them.
 */
function ModState({
  mod,
  carId,
  isOwner,
  off,
}: {
  mod: ModLine;
  carId: string;
  isOwner: boolean;
  off: boolean;
}) {
  const listing = mod.listing;
  if (listing) {
    if (listing.status === "active") {
      return (
        <Badge tone="live" href={`/listings/${listing.id}`}>
          For sale {money(listing.price)}
        </Badge>
      );
    }
    if (listing.status !== "sold" && listing.status !== "reserved" && !isOwner) return null;
    return (
      <Badge
        tone="spent"
        href={listing.status === "draft" ? `/listings/${listing.id}/edit` : `/listings/${listing.id}`}
      >
        {listing.status.charAt(0).toUpperCase() + listing.status.slice(1)}
      </Badge>
    );
  }
  // Selling starts from a part that came off. A fitted part is taken off in
  // the garage (its List it marks it removed first); a Sell it here left it
  // fitted and for sale at once.
  if (!isOwner || !off) return null;
  return (
    <ButtonLink variant="quiet" href={`/sell?car=${carId}&mod=${mod.id}`}>
      Sell it
    </ButtonLink>
  );
}

/** A tab whose rows didn't load: said, with Try again, never as empty
 *  (round 9, finding 20). */
function Unread({ what, href }: { what: string; href: string }) {
  return (
    <Alert
      role="alert"
      title={`${what} didn't load`}
      after={
        <ButtonLink variant="live" href={href}>
          Try again
        </ButtonLink>
      }
    >
      This page couldn&apos;t read them just now.
    </Alert>
  );
}

/**
 * A car's page below its head (W-9): On the car, Parts off it, Photos.
 *
 * Real tabs rather than scroll anchors: "what's for sale off this one" is a
 * place people link to. Panels are server-rendered and switched here; see
 * SheetTabs for why the state is URL-backed. The part cards are drawn by the
 * page and handed in, so they stay server components.
 */
export function CarTabs({
  about,
  gallery,
  modGroups,
  takenOff,
  forSale,
  sold,
  carTitle,
  carId,
  isOwner,
  initialTab,
  path,
  unread = {},
}: {
  about: string | null;
  gallery: GalleryImage[];
  modGroups: ModGroup[];
  /** Parts that came off this car and aren't listed: still records (A-2). */
  takenOff: ModLine[];
  /** The part cards for sale off it, and those sold, drawn by the page. */
  forSale: ReactNode;
  sold: ReactNode;
  carTitle: string;
  carId: string;
  isOwner: boolean;
  initialTab?: string;
  /** The car page's address, for Try again. */
  path: string;
  /** The reads that failed: their tab says so rather than showing empty. */
  unread?: { mods?: boolean; parts?: boolean; photos?: boolean };
}) {
  const again = (view: string) => `${path}?view=${view}`;
  const [lightbox, setLightbox] = useState<number | null>(null);

  const hasMods = modGroups.length > 0;
  const modsHavePhotos = modGroups.some((g) => g.items.some((m) => m.imageUrl));

  // What is on the car, by category, in one block. The owner's paragraph
  // is body text beside it (a member's paragraph of any length would break
  // a statement's size).
  const mods = hasMods ? (
    <Block className="carmods">
      {modGroups.map((group) => (
        <section key={group.label} aria-label={group.label} className="carmods__group">
          <SectionLabel as="p" className="carmods__label">
            {group.label}
          </SectionLabel>
          <RowList>
            {group.items.map((mod) => (
              <ModRow key={mod.id} mod={mod} carId={carId} isOwner={isOwner} plate={modsHavePhotos} />
            ))}
          </RowList>
        </section>
      ))}
    </Block>
  ) : null;

  const onTheCar = (
    <div className="mt-6">
      {unread.mods ? (
        <Unread what="The mods on this car" href={again("build")} />
      ) : about || hasMods ? (
        <div className={about && hasMods ? "grid gap-8 min-[1024px]:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]" : undefined}>
          {about && <p className="max-w-[62ch] whitespace-pre-line text-body">{about}</p>}
          {mods}
        </div>
      ) : (
        <EmptyState
          title="No mods listed yet"
          action={
            isOwner && (
              <ButtonLink variant="ghost" href={`/garage/${carId}/edit`}>
                Record a mod
              </ButtonLink>
            )
          }
        >
          {isOwner ? "The car's page starts with the first mod you record." : "The owner hasn't recorded any mods on this car yet."}
        </EmptyState>
      )}
    </div>
  );

  const partsOff = unread.parts ? (
    <div className="mt-6">
      <Unread what="The parts off this car" href={again("forsale")} />
    </div>
  ) : (
    <div className="mt-6 grid gap-10">
      {forSale ? (
        <section>
          <TileHead as="h2" label="For sale" />
          {forSale}
        </section>
      ) : null}
      {sold ? (
        <section>
          <TileHead as="h2" label="Sold" />
          {sold}
        </section>
      ) : null}
      {takenOff.length > 0 ? (
        // A-2: the parts that left the car, kept on its page, listed or not.
        <section>
          <TileHead as="h2" label="Taken off, not listed" />
          <Block>
            <RowList>
              {takenOff.map((mod) => (
                <ModRow key={mod.id} mod={mod} carId={carId} isOwner={isOwner} off plate={takenOff.some((m) => m.imageUrl)} />
              ))}
            </RowList>
          </Block>
        </section>
      ) : null}
      {!forSale && !sold && takenOff.length === 0 ? (
        <EmptyState
          icon="market"
          title="Nothing off this car yet"
          action={
            isOwner && (
              <ButtonLink variant="live" href={`/sell?car=${carId}`}>
                List a part
              </ButtonLink>
            )
          }
        >
          {isOwner
            ? "When you take a part off this car and list it, it shows up here, with the car attached."
            : "No parts from this car are for sale right now."}
        </EmptyState>
      ) : null}
    </div>
  );

  const photos = (
    <div className="mt-6">
      {unread.photos ? (
        <Unread what="This car's photos" href={again("gallery")} />
      ) : gallery.length > 0 ? (
        <VehicleGallery images={gallery} onSelect={(i) => setLightbox(i)} />
      ) : (
        <EmptyState
          icon="image"
          title="No photos yet"
          action={
            isOwner && (
              <ButtonLink variant="ghost" href={`/garage/${carId}/edit`}>
                Add photos
              </ButtonLink>
            )
          }
        >
          {isOwner ? "Photos give the car's page its face: add the first one." : "The owner hasn't photographed this car yet."}
        </EmptyState>
      )}
    </div>
  );

  // W-9's three tabs, no counts. The keys are the old ones, so old links
  // still open the right tab.
  const tabs: SheetTab[] = [
    { key: "build", label: "On the car", panel: onTheCar },
    { key: "forsale", label: "Parts off it", panel: partsOff },
    { key: "gallery", label: "Photos", panel: photos },
  ];

  return (
    <div>
      <SheetTabs tabs={tabs} initialTab={initialTab} label={`${carTitle} — build sections`} />

      <GalleryLightbox
        images={gallery}
        index={lightbox ?? 0}
        onIndexChange={setLightbox}
        open={lightbox !== null}
        onClose={() => setLightbox(null)}
        label={carTitle}
      />
    </div>
  );
}
