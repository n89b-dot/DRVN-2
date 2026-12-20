import { Alert, ObjectRow, PageHead, PageSub, RowList, RowMeta, SheetTabs, Statement } from "@/components/ui";
import { adminResolveUnlistedCar } from "@/lib/admin/actions";
import { getUnlistedCars, UNLISTED_CARS_PAGE_SIZE, type UnlistedCar, type UnlistedCarsResult } from "@/lib/admin/car-list";
import { dateSaid } from "@/lib/format";

import { ActionDialog } from "../_components/action-dialog";
import { ConsoleEmpty } from "../_components/console-empty";
import { Pager } from "../_components/pager";
import { ListedCarField } from "./listed-car-field";

export const dynamic = "force-dynamic";

const many = (n: number, one: string) => `${n.toLocaleString("en-US")} ${one}${n === 1 ? "" : "s"}`;

function saidBy(car: UnlistedCar): string {
  const years =
    car.yearFrom === null ? null : car.yearTo === null || car.yearTo === car.yearFrom ? String(car.yearFrom) : `${car.yearFrom}–${car.yearTo}`;
  return [
    car.cars > 0 && many(car.cars, "car"),
    car.listings > 0 && many(car.listings, "part"),
    years,
    `first typed ${dateSaid(car.firstAt)}`,
  ]
    .filter(Boolean)
    .join(" · ");
}

const NOTE = "Note (kept in the audit log)";

function UnlistedCarRow({ car, id }: { car: UnlistedCar; id: string }) {
  const name = `${car.make} ${car.model}`;
  const typed = { typed_make: car.make, typed_model: car.model };
  return (
    <ObjectRow
      testId="unlisted-car"
      actionsUnder
      title={name}
      meta={
        <>
          <span className="block">{saidBy(car)}</span>
          {car.near.length > 0 && <span className="block">Near it in the list: {car.near.join(", ")}</span>}
          {car.leftAt && (
            <span className="block">
              Left {dateSaid(car.leftAt)}
              {car.reason ? ` — “${car.reason}”` : ""}
            </span>
          )}
        </>
      }
    >
      <div className="mt-3 flex flex-wrap gap-2">
        <ActionDialog
          action={adminResolveUnlistedCar}
          cannotUndo
          title={`Which car is ${name}?`}
          trigger="Choose from the list"
          hidden={{ ...typed, decision: "list" }}
          // A wider car would make a seller's part claim more fit than they wrote.
          confirmNote={`Only choose the same car under another spelling. If this one is narrower than anything in the list, add it or leave it instead: every car and part that says “${name}” will say the car you choose, and be matched by it.`}
          fields={[{ kind: "reason", label: NOTE, placeholder: "A spelling of a car the list has" }]}
          submitLabel="Use this car"
        >
          <ListedCarField id={`listed-car-${id}`} />
        </ActionDialog>
        <ActionDialog
          action={adminResolveUnlistedCar}
          cannotUndo
          title={`Add ${name} to the list`}
          trigger="Add to the list"
          hidden={{ ...typed, decision: "list" }}
          confirmNote={`Everyone can choose it from then on, spelled as it is here. Every car and part that says “${name}” is matched by it. A performance model with its own badge is a model of its own; a trim is not.`}
          fields={[
            { kind: "text", name: "list_make", label: "Make", defaultValue: car.make },
            { kind: "text", name: "list_model", label: "Model", defaultValue: car.model },
            { kind: "reason", label: NOTE, placeholder: "A real model the list didn't have" },
          ]}
          submitLabel="Add to the list"
        />
        {!car.leftAt && (
          <ActionDialog
            action={adminResolveUnlistedCar}
            title={`Leave ${name} as typed`}
            trigger="Leave it"
            hidden={{ ...typed, decision: "leave" }}
            confirmNote="Nothing changes on the cars and parts that say it, and no part is matched to it. It moves to Left as typed, where it can still be added."
            fields={[{ kind: "reason", label: NOTE, placeholder: "A one-off build" }]}
            submitLabel="Leave it"
          />
        )}
      </div>
    </ObjectRow>
  );
}

function CarsPanel({ tab, result, href, empty }: { tab: "open" | "left"; result: UnlistedCarsResult; href: (page: number) => string; empty: { title: string; body: string } }) {
  if (result.failed)
    return (
      <Alert tone="live" className="mt-4" title="The cars couldn't be read">
        Couldn&apos;t read this just now. Reload to try again.
      </Alert>
    );
  if (!result.rows.length) return <ConsoleEmpty className="mt-4" title={empty.title} body={empty.body} />;
  const before = result.page * UNLISTED_CARS_PAGE_SIZE;
  return (
    <>
      {result.total > result.rows.length && (
        <RowMeta className="mt-3 !mb-0">
          Showing {before + 1}–{before + result.rows.length} of {result.total}
        </RowMeta>
      )}
      <RowList className="mt-4">
        {result.rows.map((car, index) => (
          <UnlistedCarRow key={`${car.make}|${car.model}`.toLowerCase()} car={car} id={`${tab}-${index}`} />
        ))}
      </RowList>
      <Pager page={result.page} hasMore={result.hasMore} href={href} prevLabel="← Back" nextLabel="More →" />
    </>
  );
}

/**
 * The cars DRVN's list doesn't have (docs/decisions/one-car-picker.md): a
 * garage car, or a car a part is said to fit, that a member typed under "My
 * car isn't listed". Staff name each one, which ties every row that says it
 * to the list, or leave it as typed.
 */
export default async function AdminCarsPage({ searchParams }: { searchParams: Promise<{ view?: string; page?: string }> }) {
  const { view, page: pageParam } = await searchParams;
  const page = Math.max(0, Number.parseInt(pageParam ?? "0", 10) || 0);
  const [open, left] = await Promise.all([
    getUnlistedCars("open", { page: view === "left" ? 0 : page }),
    getUnlistedCars("left", { page: view === "left" ? page : 0 }),
  ]);
  const href = (tab: "open" | "left") => (target: number) =>
    `/admin/cars?${new URLSearchParams({ ...(tab === "left" && { view: "left" }), ...(target > 0 && { page: String(target) }) })}`;

  return (
    <>
      <PageHead eyebrow="Cars">
        <Statement size="s">
          {open.failed ? (
            <>
              <strong>Couldn&apos;t read</strong> the cars just now.
            </>
          ) : open.total > 0 ? (
            <>
              <strong>{open.total} to decide,</strong> most used first.
            </>
          ) : (
            <>
              <strong>Nothing</strong> to decide.
            </>
          )}
        </Statement>
        <PageSub keep>
          Cars members typed because DRVN&apos;s list doesn&apos;t have them. No part is matched to one until it is in the list.
        </PageSub>
      </PageHead>

      <SheetTabs
        label="Cars not in the list"
        initialTab={view === "left" ? "left" : "open"}
        tabs={[
          {
            key: "open",
            label: "To decide",
            panel: (
              <CarsPanel
                tab="open"
                result={open}
                href={href("open")}
                empty={{ title: "Nothing to decide", body: "A car typed under “My car isn't listed” lands here as soon as it is saved." }}
              />
            ),
          },
          {
            key: "left",
            label: "Left as typed",
            panel: <CarsPanel tab="left" result={left} href={href("left")} empty={{ title: "None left as typed", body: "A car you leave moves here, and can still be added." }} />,
          },
        ]}
      />
    </>
  );
}
