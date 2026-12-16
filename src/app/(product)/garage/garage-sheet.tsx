import Link from "next/link";

import { LiveDim, Rv } from "@/components/livesheet";
import type { GarageSheet } from "./garage-data";
import { GenerationPicker } from "./generation-picker";
import { PlateSwiper } from "./plate-swiper";
import { SheetActions } from "./sheet-actions";
import { SheetDetails } from "./sheet-details";
import { carTitle } from "@/lib/vehicles/label";
import { Badge, SectionLabel } from "@/components/ui";

const DAY = 864e5;

function daysSince(iso: string): number {
  return Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / DAY));
}

/** "in the garage 3 months" — how long this car has been on the sheet. */
function tenure(iso: string): string {
  const d = daysSince(iso);
  if (d < 1) return "added today";
  if (d < 14) return `${d} day${d === 1 ? "" : "s"} in the garage`;
  if (d < 60) return `${Math.floor(d / 7)} weeks in the garage`;
  if (d < 365) return `${Math.floor(d / 30)} months in the garage`;
  const y = Math.floor(d / 365);
  return `${y} year${y === 1 ? "" : "s"} in the garage`;
}

type WorkOrder = { label: string; href: string; live?: boolean };

/**
 * What's next for this car — the sheet's open work orders, in the order a
 * workshop would take them: money waiting beats housekeeping, and the
 * build page's gaps come before a reminder to list. Stops at three so the
 * list is a plan, not a backlog. Empty when the sheet is in good order.
 */
export function workOrders(s: GarageSheet): WorkOrder[] {
  const out: WorkOrder[] = [];
  if (s.openOffers > 0)
    out.push({
      label: `${s.openOffers} open offer${s.openOffers === 1 ? "" : "s"} on parts off this car`,
      href: "/offers",
      live: true,
    });
  if (!s.cover_image_url)
    out.push({ label: "No cover photo yet", href: `/garage/${s.id}/edit` });
  if (s.mods === 0)
    out.push({ label: "Mod list is empty", href: `/garage/${s.id}/edit` });
  if (!s.is_public)
    out.push({ label: "Build page is private", href: `/garage/${s.id}/edit` });
  if (s.partsLive === 0 && s.partsHeld === 0 && s.mods > 0)
    out.push({ label: "Nothing listed off it yet", href: `/sell?car=${s.id}` });
  return out.slice(0, 3);
}

export function GarageSheetCard({
  sheet,
  stagger,
}: {
  sheet: GarageSheet;
  stagger: number;
}) {
  const s = sheet;
  const title = carTitle(s);
  const orders = workOrders(s);
  const dims = [
    { label: "Parts live", value: s.partsLive, live: s.openOffers > 0 },
    { label: "In checkout", value: s.partsHeld },
    { label: "Sold", value: s.partsSold },
  ].filter((d) => d.value > 0);
  const sheetNo = String(s.index).padStart(2, "0");

  return (
    <Rv
      as="article"
      className="gsheet"
      stagger={stagger}
      aria-labelledby={`gsheet-${s.id}`}
    >
      {/* The plate: swipe through the car's photos in place (PlateSwiper);
          the plate itself still opens the build page. */}
      <PlateSwiper photos={s.photoUrls} href={`/cars/${s.slug}`} title={title} sheetNo={sheetNo} />

      <div className="gsheet__body">
        <header className="gsheet__head">
          <SectionLabel>
            {tenure(s.created_at)}
            {!s.is_public && <Badge tone="muted" className="gsheet__flag">Private</Badge>}
          </SectionLabel>
          <h2 id={`gsheet-${s.id}`} className="gsheet__name">
            <Link href={`/cars/${s.slug}`} className="gsheet__namelink">
              {title}
              <span className="gsheet__go" aria-hidden="true">
                →
              </span>
            </Link>
          </h2>
        </header>

        {/* The measured half folds behind this digest — closed by default on
            phones, open on desktop, toggleable everywhere; the tool rail
            stays out when it's folded. */}
        <SheetDetails
          digest={[
            `${s.partsLive} live`,
            s.partsSold > 0 ? `${s.partsSold} sold` : null,
            orders.length ? `${orders.length} to do` : "in order",
          ]
            .filter(Boolean)
            .join(" · ")}
        >
          {/* The measured car — only the dimensions it has. Zeroes were
              drawn as blank spines under a digest line that had just said
              the same numbers, so a new car showed four empty measures. */}
          {dims.length > 0 && (
            <div className="gsheet__dims" data-testid="car-dims">
              {dims.map((d) => (
                <LiveDim key={d.label} label={d.label} value={d.value} live={d.live} />
              ))}
            </div>
          )}

          <div className="gsheet__notes">
            {/* Next — open work orders, or the all-clear. The only note, so
                it takes both of the grid's columns. */}
            <div className="gsheet__note col-span-full">
              <SectionLabel variant="heading">Next</SectionLabel>
              {/* A changeover year: which generation is it? Asked here, once,
                  before the work orders — fitment hangs on the answer. */}
              {s.generationId == null && s.generationChoices.length > 1 && (
                <GenerationPicker carId={s.id} choices={s.generationChoices} />
              )}
              {orders.length ? (
                <ul className="gsheet__orders">
                  {orders.map((o) => (
                    <li key={o.label}>
                      <Link
                        href={o.href}
                        className={`gsheet__order${o.live ? " gsheet__order--live" : ""}`}
                      >
                        {/* A derived state that links to its fix — not a
                            task to tick, so no checkbox. */}
                        {o.label}
                        <span className="gsheet__ordergo" aria-hidden="true">
                          →
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="gsheet__empty">
                  Sheet is in order. Nothing waiting on you.
                </p>
              )}
            </div>
          </div>
        </SheetDetails>

        <SheetActions carId={s.id} partsHref={s.partsHref} />
      </div>
    </Rv>
  );
}
