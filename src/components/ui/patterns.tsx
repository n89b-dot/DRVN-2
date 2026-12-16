import type { ReactNode } from "react";


import { Block } from "./block";
import { FactLine, type LineFact } from "./fact-line";
import { Avatar, Media, MEDIA_SIZES } from "./primitives";
import { Statement } from "./statement";
import { TextLink } from "./text-link";

export type GalleryImage = { url: string; alt?: string | null };

/** Quiet mono ref-link for a profile's website. */
export function WebsitePill({ label, href }: { label: string; href: string }) {
  return (
    <TextLink href={href.startsWith("http") ? href : `https://${href}`} external>
      {label} ↗
    </TextLink>
  );
}

/**
 * Who a member is, beside their main car's photo (P-11): a raised block with
 * their photo, their name as the page's statement, a grey line of handle,
 * place and when they joined, their tagline and bio, their links, the
 * actions and a one-line hint under them. Their facts sit under the block as
 * a line of text. At 1024px and up the car's photo stands to the right; on a
 * phone it comes first, full width.
 *
 * Nothing is drawn on the car's photo. With no photo it is the grey block
 * with the garage mark, at the same size.
 */
export function ProfileHeader({
  name,
  handle,
  avatarUrl,
  details,
  badge,
  tagline,
  bio,
  links,
  action,
  hint,
  facts,
  carPhotoUrl,
}: {
  name: string;
  /** "@kaitosgarage". */
  handle?: string;
  avatarUrl?: string | null;
  /** The grey line after the handle: place, "Member since 2026", a shop's
   *  returns. Empty ones are left out. */
  details?: (string | null | undefined)[];
  /** Beside the name: a shop's Verified badge. */
  badge?: ReactNode;
  /** Their one line, a little larger than the bio. */
  tagline?: string | null;
  bio?: string | null;
  /** Their website first, then their other links, each opening outside. */
  links?: { label: string; href: string }[];
  /** The buttons: Follow (black) and Share for a visitor; Edit profile,
   *  Share and View public for the member. */
  action?: ReactNode;
  /** One grey line under the buttons ("Follow Kaito and their new parts
   *  show up on your Home"). */
  hint?: ReactNode;
  /** Rating, sold, followers, following, cars. Zeros are left out. */
  facts?: LineFact[];
  /** Their main car's cover, borrowed (P-1). Never a separate upload; see
   *  lib/cars/banner.ts for which photo, and why a private car's never is. */
  carPhotoUrl?: string | null;
}) {
  const line = [handle, ...(details ?? [])].filter(Boolean) as string[];
  return (
    <section className="profintro" aria-label={name}>
      <div className="profintro__photo" data-testid="profile-photo">
        <Media src={carPhotoUrl ?? undefined} alt="" className="h-full w-full" fallback="car" sizes={MEDIA_SIZES.feature} eager />
      </div>
      <div className="profintro__side">
        <Block className="profintro__id">
          <div className="profintro__who">
            <Avatar size="lg" src={avatarUrl} alt={name} name={name} />
            <div className="min-w-0">
              <Statement as="h1" size="m" className="profintro__name">
                {name}
              </Statement>
              {(line.length > 0 || badge) && (
                <p className="profintro__line">
                  {line.join(" · ")}
                  {badge ? <> {badge}</> : null}
                </p>
              )}
            </div>
          </div>
          {tagline && <p className="profintro__tagline">{tagline}</p>}
          {bio && <p className="profintro__bio">{bio}</p>}
          {links && links.length > 0 && (
            <p className="profintro__links">
              {links.map((l) => (
                <WebsitePill key={l.href} label={l.label} href={l.href} />
              ))}
            </p>
          )}
          {action && <div className="profintro__actions">{action}</div>}
          {hint && <p className="profintro__hint">{hint}</p>}
        </Block>
        {facts && <FactLine facts={facts} className="profintro__facts" />}
      </div>
    </section>
  );
}

/**
 * Asymmetric vehicle gallery — hero + supporting media plates, tone-separated.
 * When `onSelect` is given, tiles become buttons (used for the lightbox).
 */
export function VehicleGallery({
  images,
  onSelect,
}: {
  images: GalleryImage[];
  onSelect?: (index: number) => void;
}) {
  if (!images.length) return null;
  const [hero, ...rest] = images;

  const tile = (image: GalleryImage, index: number, className: string) => {
    const media = <Media src={image.url} alt={image.alt ?? "Car photo"} className={`${className} w-full`} role="card" />;
    if (!onSelect) return <div key={index}>{media}</div>;
    return (
      <button
        key={index}
        type="button"
        onClick={() => onSelect(index)}
        className="block w-full transition hover:opacity-85"
      >
        {media}
      </button>
    );
  };

  return (
    <div className="grid gap-3">
      {/* Single column below sm — the fixed 1fr/0.7fr split otherwise squeezed
          the hero and side stack side by side on a phone. */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_0.7fr]">
        {tile(hero, 0, "h-56 rounded-r")}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {rest.slice(0, 2).map((image, i) => tile(image, i + 1, "h-[104px] rounded-ctl"))}
        </div>
      </div>
      {rest.length > 2 && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {rest.slice(2, 5).map((image, i) => tile(image, i + 3, "h-24 rounded-ctl"))}
        </div>
      )}
    </div>
  );
}

/** Ruled key/value spec table (Wheels & Tires etc.). */
export function KeyValueTable({ rows }: { rows: { label: string; value: string }[] }) {
  return (
    <table className="spec">
      <tbody>
        {rows.map((row, index) => (
          <tr key={`${row.label}-${index}`}>
            <td>{row.label}</td>
            <td>{row.value}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
