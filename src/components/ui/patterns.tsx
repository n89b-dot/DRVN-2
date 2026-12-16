import type { ReactNode } from "react";


import { Avatar, Media } from "./primitives";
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
 * Identity block at the top of profile and car sheets: monogram/media plate,
 * name, mono handle line, optional action slot.
 */
export function ProfileHeader({
  name,
  handle,
  tagline,
  website,
  action,
  avatarSquare = false,
  avatarUrl,
  bannerUrl,
  stats,
  location,
}: {
  name: string;
  handle?: string;
  tagline?: string | null;
  website?: { label: string; href: string };
  action?: ReactNode;
  avatarSquare?: boolean;
  avatarUrl?: string | null;
  /** A car's cover, borrowed (P-1). Never a separate upload — see
   *  lib/cars/banner.ts for which photo, and why a private car's never is. */
  bannerUrl?: string | null;
  /** followers · following · cars, as already-formatted pairs. */
  stats?: { label: string; value: string }[];
  location?: string | null;
}) {
  void avatarSquare; // everything on the sheet is a soft square plate
  return (
    <div className="profhead">
      {/* The band is always there: with no eligible cover it is a plain tile,
          so a profile without a car still has a header, not a hole. Nothing
          is typeset on the photo — the identity row sits below it. */}
      <span className="profhead__banner">
        {bannerUrl && <Media src={bannerUrl} alt="" className="h-full w-full" role="hero" />}
      </span>
      <header className="profhead__body">
        <span className="profhead__avatar">
          <Avatar size="xl" src={avatarUrl} alt={name} name={name} />
        </span>
        <div className="profhead__id">
          <h1 className="text-title font-semibold leading-tight tracking-[-0.01em]">{name}</h1>
          {handle && <p className="kv mt-1 text-dim">{handle}</p>}
          {tagline && <p className="mt-2 max-w-[56ch] text-body text-dim">{tagline}</p>}
          {(location || website) && (
            <p className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2">
              {location && <span className="kv text-dim">{location}</span>}
              {website && <WebsitePill label={website.label} href={website.href} />}
            </p>
          )}
        </div>
        {(stats?.length || action) && (
          <div className="profhead__side">
            {stats && stats.length > 0 && (
              <dl className="profhead__stats">
                {stats.map((stat) => (
                  // A zero is a fact, not a headline: it steps back to dim.
                  <div key={stat.label} className={stat.value === "0" ? "is-zero" : undefined}>
                    <dt>{stat.label}</dt>
                    <dd>{stat.value}</dd>
                  </div>
                ))}
              </dl>
            )}
            {action && <div className="max-w-full min-w-0">{action}</div>}
          </div>
        )}
      </header>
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
