
import { adminRemoveListing, adminRestoreListing } from "@/lib/admin/actions";
import { LISTINGS_PAGE_SIZE, searchListings } from "@/lib/admin/queries";
import type { Listing } from "@/lib/database.types";
import { CATEGORIES, formatPrice } from "@/lib/marketplace/taxonomy";
import { personLabel } from "@/lib/format";

import { ActionDialog } from "../_components/action-dialog";
import { ConsoleEmpty } from "../_components/console-empty";
import { Pager } from "../_components/pager";
import { StatusChip, type StatusTone } from "@/components/commerce";
import {
  buttonClass,
  DataTable,
  Disclosure,
  FilterGroup,
  FilterLink,
  HiddenField,
  PageHead,
  RowMeta,
  RowTitle,
  SearchField,
} from "@/components/ui";

export const dynamic = "force-dynamic";

const STATUSES: Listing["status"][] = ["active", "paused", "draft", "reserved", "sold", "archived", "removed"];
const STATUS_WORD: Record<Listing["status"], string> = {
  active: "Active",
  paused: "Paused",
  draft: "Draft",
  reserved: "Reserved",
  sold: "Sold",
  archived: "Archived",
  removed: "Removed",
};
// One dot a row, in the state's colour: green on sale, amber held for a
// buyer, deep red taken down, grey for the rest.
const STATUS_TONE: Record<Listing["status"], StatusTone> = {
  active: "ok",
  paused: "quiet",
  draft: "quiet",
  reserved: "warn",
  sold: "quiet",
  archived: "quiet",
  removed: "danger",
};

/**
 * Moderation over stock: search, takedown with a seller-visible reason,
 * restore (to paused — the seller republishes deliberately). Sold/reserved
 * rows can't be taken down; the order is the thing to resolve there.
 */
export default async function AdminListingsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; status?: string; category?: string; page?: string }>;
}) {
  const { q, status, category, page: pageParam } = await searchParams;
  const activeCategory = CATEGORIES.some((c) => c.slug === category) ? category : undefined;
  const page = Math.max(0, Number.parseInt(pageParam ?? "0", 10) || 0);
  const activeStatus = STATUSES.includes(status as Listing["status"])
    ? (status as Listing["status"])
    : undefined;
  const { rows, total, hasMore } = await searchListings({ query: q, status: activeStatus, category: activeCategory, page });

  const linkParams = (overrides: Record<string, string | undefined> = {}) => {
    const params = {
      ...(q ? { q } : {}),
      ...(activeStatus ? { status: activeStatus } : {}),
      ...(activeCategory ? { category: activeCategory } : {}),
      ...overrides,
    };
    return new URLSearchParams(
      Object.entries(params).filter((e): e is [string, string] => Boolean(e[1]))
    );
  };
  const pagerHref = (target: number) =>
    `/admin/listings?${linkParams(target > 0 ? { page: String(target) } : {})}`;

  return (
    <>
      <PageHead
        reveal
        title="Listings"
        sub="Takedowns are recorded with a reason the seller sees; restores land as paused."
      />

      <div className="mb-4 grid gap-3">
        <form method="get" role="search">
          <SearchField label="Search listings" defaultValue={q ?? ""} placeholder="Search titles…" />
          {activeStatus && <HiddenField name="status" value={activeStatus} />}
          {activeCategory && <HiddenField name="category" value={activeCategory} />}
        </form>

        <FilterGroup label="Status" ariaLabel="Filter by status">
          <FilterLink selected={!activeStatus} href={`/admin/listings?${linkParams({ status: undefined })}`}>
            All
          </FilterLink>
          {STATUSES.map((s) => (
            <FilterLink selected={activeStatus === s} key={s} href={`/admin/listings?${linkParams({ status: s })}`}>
              {STATUS_WORD[s]}
            </FilterLink>
          ))}
        </FilterGroup>

        <FilterGroup label="Category" ariaLabel="Filter by category">
          <FilterLink selected={!activeCategory} href={`/admin/listings?${linkParams({ category: undefined })}`}>
            All
          </FilterLink>
          {CATEGORIES.map((c) => (
            <FilterLink selected={activeCategory === c.slug} key={c.slug} href={`/admin/listings?${linkParams({ category: c.slug })}`}>
              {c.label}
            </FilterLink>
          ))}
        </FilterGroup>
      </div>

      {rows.length ? (
        <>
        <RowMeta className="mb-2">
          {total} listing{total === 1 ? "" : "s"}
          {total > rows.length &&
            ` · showing ${page * LISTINGS_PAGE_SIZE + 1}–${page * LISTINGS_PAGE_SIZE + rows.length}`}
        </RowMeta>
        <DataTable
          caption="Listings"
          captionHidden
          rows={rows}
          rowKey={(l) => l.id}
          columns={[
            {
              key: "listing",
              head: "Listing",
              cell: (l) => (
                <>
                  <RowTitle href={`/listings/${l.id}`} className="block">
                    {l.title}
                  </RowTitle>
                  <RowMeta as="span" className="mt-1 block">
                    {l.category}
                    {l.condition && ` · ${l.condition.replace("_", " ")}`}
                    {" · listed "}
                    {new Date(l.created_at).toLocaleDateString()}
                  </RowMeta>
                  {l.status === "removed" && l.removed_reason && (
                    <RowMeta as="span" className="mt-1 block">
                      “{l.removed_reason}”
                    </RowMeta>
                  )}
                  {(l.imageUrl || l.description) && (
                    <Disclosure className="mt-1" summary="preview">
                      <div className="mt-2 flex max-w-[52ch] gap-3">
                        {l.imageUrl && (
                          // eslint-disable-next-line @next/next/no-img-element -- moderation preview of user uploads; keep it out of the image optimizer
                          <img src={l.imageUrl} alt="" className="h-20 w-20 shrink-0 rounded-lg object-cover" />
                        )}
                        {l.description && (
                          <RowMeta className="whitespace-pre-line">
                            {l.description.length > 280 ? `${l.description.slice(0, 280)}…` : l.description}
                          </RowMeta>
                        )}
                      </div>
                    </Disclosure>
                  )}
                </>
              ),
            },
            { key: "seller", head: "Seller", cell: (l) => personLabel(l.seller) },
            { key: "asking", head: "Asking", numeric: true, cell: (l) => formatPrice(l.price_cents) },
            { key: "status", head: "Status", cell: (l) => <StatusChip tone={STATUS_TONE[l.status]}>{STATUS_WORD[l.status]}</StatusChip> },
          ]}
          actionHead="Actions"
          action={(l) =>
            l.status === "removed" ? (
              <ActionDialog
                action={adminRestoreListing}
                title={`Restore “${l.title}”`}
                trigger="Restore"
                triggerClassName={buttonClass("quiet")}
                hidden={{ listing_id: l.id }}
                confirmNote="Returns the listing to the seller as paused; they choose to republish."
                fields={[{ kind: "reason" }]}
                submitLabel="Restore listing"
              />
            ) : ["reserved", "sold"].includes(l.status) ? (
              <RowMeta as="span">via order</RowMeta>
            ) : (
              <ActionDialog
                action={adminRemoveListing}
                title={`Remove “${l.title}”`}
                trigger="Take down"
                triggerClassName={buttonClass("quiet")}
                hidden={{ listing_id: l.id }}
                confirmNote="Removes the listing from the marketplace immediately. The reason is shown to the seller."
                fields={[{ kind: "reason", label: "Reason — the seller is told this", placeholder: "e.g. Prohibited item — airbag (terms §4)" }]}
                submitLabel="Remove listing"
              />
            )
          }
        />
        <Pager page={page} hasMore={hasMore} href={pagerHref} />
        </>
      ) : (
        <ConsoleEmpty
          title="No listings match"
          body="Try a different search or status filter."
          actionHref="/admin/listings"
          actionLabel="Clear the search"
        />
      )}
    </>
  );
}
