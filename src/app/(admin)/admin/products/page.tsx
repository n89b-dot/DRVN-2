
import { Alert, Deck, FilterGroup, FilterLink, MetricCard, PageHead, PageSub, RowMeta, SheetTabs, Statement } from "@/components/ui";
import { dayTimeSaid } from "@/lib/format";
import {
  getIdentityReviews,
  getProductCoverage,
  IDENTITY_REVIEW_KINDS,
  IDENTITY_REVIEWS_PAGE_SIZE,
  type IdentityReviewKind,
  type IdentityReviewsResult,
} from "@/lib/admin/product-identity";

import { ConsoleEmpty } from "../_components/console-empty";
import { Pager } from "../_components/pager";
import { IdentityReviewList } from "./review-list";

export const dynamic = "force-dynamic";

const pct = (part: number, whole: number) => (whole > 0 ? `${Math.round((part / whole) * 100)}%` : "—");

const READ_FAILED = "Couldn't read this just now. Reload to try again.";

function ReviewsPanel({
  result,
  empty,
  pagerHref,
  older,
}: {
  result: IdentityReviewsResult;
  empty: { title: string; body: string };
  pagerHref: (page: number) => string;
  older: boolean;
}) {
  if (result.failed) return <Alert tone="live" className="mt-4" title="The reviews couldn't be read">{READ_FAILED}</Alert>;
  if (!result.rows.length) return <ConsoleEmpty className="mt-4" title={empty.title} body={empty.body} />;
  return (
    <>
      {result.total > result.rows.length && (
        <RowMeta className="mt-3 !mb-0">
          Showing {result.page * IDENTITY_REVIEWS_PAGE_SIZE + 1}–{result.page * IDENTITY_REVIEWS_PAGE_SIZE + result.rows.length} of{" "}
          {result.total}
        </RowMeta>
      )}
      <IdentityReviewList rows={result.rows} />
      <Pager
        page={result.page}
        hasMore={result.hasMore}
        href={pagerHref}
        prevLabel={older ? "← Newer" : "← Back"}
        nextLabel={older ? "Older →" : "More →"}
      />
    </>
  );
}

/**
 * Product identity the graph couldn't decide (B1). grow_products() makes a
 * product for every brand + part number members write and merges only on
 * the same brand and number or a brand-scoped "same product" link; anything
 * else that looks like one part lands here. Coverage is from its latest run.
 */
export default async function AdminProductsPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string; kind?: string; page?: string }>;
}) {
  const { view, kind, page: pageParam } = await searchParams;
  const page = Math.max(0, Number.parseInt(pageParam ?? "0", 10) || 0);
  const activeKind = IDENTITY_REVIEW_KINDS.some((k) => k.kind === kind) ? (kind as IdentityReviewKind) : undefined;
  const [read, open, closed, every] = await Promise.all([
    getProductCoverage(),
    getIdentityReviews("open", { kind: activeKind, page: view === "closed" ? 0 : page }),
    getIdentityReviews("closed", { kind: activeKind, page: view === "closed" ? page : 0 }),
    // The head counts every open review, whatever kind is chosen.
    activeKind ? getIdentityReviews("open", { page: 0 }) : null,
  ]);
  const head = every ?? open;

  const pagerHref = (tab: "open" | "closed") => (target: number) =>
    `/admin/products?${new URLSearchParams({
      ...(activeKind ? { kind: activeKind } : {}),
      ...(tab === "closed" ? { view: "closed" } : {}),
      ...(target > 0 ? { page: String(target) } : {}),
    })}`;
  const kindHref = (k?: string) =>
    `/admin/products?${new URLSearchParams({ ...(k ? { kind: k } : {}), ...(view === "closed" ? { view } : {}) })}`;
  const coverage = read === "failed" ? null : read;
  const unmeasured = read === "failed" ? READ_FAILED : "Not measured yet";
  const explain = activeKind ? IDENTITY_REVIEW_KINDS.find((k) => k.kind === activeKind)?.explain : undefined;

  return (
    <>
      <PageHead eyebrow="Products">
        <Statement size="s">
          {head.failed ? (
            <>
              <strong>Couldn&apos;t read</strong> the reviews just now.
            </>
          ) : head.total > 0 ? (
            <>
              <strong>{head.total} to decide,</strong> oldest first.
            </>
          ) : (
            <>
              <strong>Nothing</strong> to decide.
            </>
          )}
        </Statement>
        <PageSub keep>
          Part identity the graph couldn&apos;t decide on its own. Only the same brand and number, a brand-scoped “same product” link or a decision here makes two records one product.
        </PageSub>
      </PageHead>

      <Deck as="section" layout="figures" aria-label="Product coverage" className="mb-6">
        <MetricCard
          label="Listings with a product"
          value={coverage ? pct(coverage.listings.withProduct, coverage.listings.withNumber) : "—"}
          blank={!coverage || coverage.listings.withNumber === 0}
        >
          <RowMeta>
            {coverage
              ? `${coverage.listings.withProduct} of ${coverage.listings.withNumber} with a part number · ${coverage.listings.withNumber - coverage.listings.withBrandAndNumber} without a brand`
              : unmeasured}
          </RowMeta>
        </MetricCard>
        <MetricCard
          label="Build lines with a product"
          value={coverage ? pct(coverage.modItems.withProduct, coverage.modItems.withNumber) : "—"}
          blank={!coverage || coverage.modItems.withNumber === 0}
        >
          <RowMeta>
            {coverage
              ? `${coverage.modItems.withProduct} of ${coverage.modItems.withNumber} with a part number · ${coverage.modItems.withNumber - coverage.modItems.withBrandAndNumber} without a brand`
              : unmeasured}
          </RowMeta>
        </MetricCard>
        <MetricCard label="Products" value={coverage ? String(coverage.products.active) : "—"} blank={!coverage?.products.active}>
          <RowMeta>
            {coverage
              ? `${coverage.productsOnListingsAndBuilds} both listed and on a build · ${coverage.products.merged} merged · measured ${dayTimeSaid(coverage.ranAt)}`
              : read === "failed"
                ? READ_FAILED
                : "Grows hourly from listings and builds"}
          </RowMeta>
        </MetricCard>
      </Deck>

      <FilterGroup ariaLabel="Filter by kind" className="mb-2">
        <FilterLink selected={!activeKind} href={kindHref()}>
          All
        </FilterLink>
        {IDENTITY_REVIEW_KINDS.map((k) => (
          <FilterLink selected={activeKind === k.kind} key={k.kind} href={kindHref(k.kind)}>
            {k.label}
          </FilterLink>
        ))}
      </FilterGroup>
      {explain && <RowMeta className="mb-4">{explain}</RowMeta>}

      <SheetTabs
        label="Identity reviews"
        initialTab={view === "closed" ? "closed" : "open"}
        tabs={[
          {
            key: "open",
            label: "Open",
            panel: (
              <ReviewsPanel
                result={open}
                older={false}
                pagerHref={pagerHref("open")}
                empty={
                  activeKind
                    ? { title: "Nothing matches", body: "No open review is of this kind." }
                    : { title: "Nothing to decide", body: "Ambiguous part identity lands here after each hourly run." }
                }
              />
            ),
          },
          {
            key: "closed",
            label: "Decided",
            panel: (
              <ReviewsPanel
                result={closed}
                older
                pagerHref={pagerHref("closed")}
                empty={
                  activeKind
                    ? { title: "Nothing matches", body: "No decided review is of this kind." }
                    : { title: "No decisions yet", body: "Reviews move here once merged, kept separate or dismissed." }
                }
              />
            ),
          },
        ]}
      />
    </>
  );
}
