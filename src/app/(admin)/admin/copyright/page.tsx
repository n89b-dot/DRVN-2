import { StatusChip } from "@/components/commerce";
import { DataRow, ObjectRow, PageHead, PageSub, RowList, RowMeta, SheetTabs, Statement, TextLink } from "@/components/ui";
import { dateSaid } from "@/lib/format";
import { adminCopyrightTakedown, adminRejectCopyrightNotice } from "@/lib/admin/actions";
import { getCopyrightNotices, type CopyrightNoticeRow } from "@/lib/admin/copyright";
import { copyrightHosts } from "@/lib/copyright/hosts";
import { takedownTargets } from "@/lib/copyright/notice";

import { ActionDialog } from "../_components/action-dialog";
import { ConsoleEmpty } from "../_components/console-empty";
import { Pager } from "../_components/pager";

export const dynamic = "force-dynamic";

function daysSince(iso: string): number {
  return Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000));
}

function waited(iso: string): string {
  const d = daysSince(iso);
  return d === 0 ? "today" : d === 1 ? "1 day" : `${d} days`;
}

type Takedown = {
  removedListings?: string[];
  keptListingStatus?: string[];
  objects?: string[];
  stillReferenced?: string[];
  purged?: Record<string, number>;
};

function OpenNotice({ notice }: { notice: CopyrightNoticeRow }) {
  const targets = takedownTargets(notice.content_urls, copyrightHosts());
  return (
    <ObjectRow
      testId="copyright-notice"
      actionsUnder
      title={notice.claimant_name}
      meta={`${notice.claimant_email} · ${dateSaid(notice.created_at)}${notice.rights_holder ? ` · for ${notice.rights_holder}` : ""}`}
      actions={<RowMeta as="span">{waited(notice.created_at)}</RowMeta>}
    >
      <p className="mt-2 text-body">“{notice.work_description}”</p>
      <ul className="mt-2 grid gap-1">
        {notice.content_urls.map((url) => (
          <RowMeta as="li" key={url} className="!mb-0 break-all">
            <TextLink href={url} external>
              {url}
            </TextLink>
          </RowMeta>
        ))}
      </ul>
      <div className="mt-2">
        <DataRow label="Listings found" value={targets.listingIds.length || "None"} />
        <DataRow label="Photos found" value={targets.mediaUrls.length || "None"} />
        {targets.other.length > 0 && (
          <DataRow
            label="Needs a look"
            value={targets.other.length}
            note="Links that aren't a listing or a photo: open them and paste their photo links below."
          />
        )}
        <DataRow label="Signed" value={notice.signature} note={notice.claimant_address} />
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <ActionDialog
          action={adminCopyrightTakedown}
          cannotUndo
          title="Take this content down"
          trigger="Take down"
          hidden={{
            notice_id: notice.id,
            listing_ids: targets.listingIds.join(" "),
            media_urls: targets.mediaUrls.join(" "),
          }}
          confirmNote={`Removes ${targets.listingIds.length} listing(s) from the marketplace and every photo of them, plus ${targets.mediaUrls.length} photo link(s) named, wherever DRVN holds them — galleries, avatars and the copy frozen on buyers' orders. The photos are deleted from storage and blocked from the image cache. The members are told why. Needs a fresh authenticator check.`}
          fields={[
            {
              kind: "text",
              name: "more",
              label: "More listings or photo links",
              optional: true,
              hint: "Listing ids, listing pages or photo links, separated by spaces.",
            },
            { kind: "reason", label: "Note to the member and the audit log", placeholder: "Copyright notice from the photographer" },
          ]}
          submitLabel="Take down"
        />
        <ActionDialog
          action={adminRejectCopyrightNotice}
          cannotUndo
          title="Close this notice with no action"
          trigger="Reject"
          hidden={{ notice_id: notice.id }}
          confirmNote="For a notice that is incomplete or doesn't concern DRVN. Nothing is removed. Reply to the claimant yourself with the reason."
          fields={[{ kind: "reason", label: "Why (audit log)", placeholder: "No DRVN link, or the statements are missing" }]}
          submitLabel="Close notice"
        />
      </div>
    </ObjectRow>
  );
}

function ClosedNotice({ notice }: { notice: CopyrightNoticeRow }) {
  const takedown = (notice.takedown ?? {}) as Takedown;
  return (
    <ObjectRow
      actionsUnder
      title={notice.claimant_name}
      meta={`${notice.resolved_at ? `${dateSaid(notice.resolved_at)} · ` : ""}“${notice.resolution_note}”`}
      actions={
        <StatusChip tone={notice.status === "actioned" ? "ok" : "quiet"}>
          {notice.status === "actioned" ? "Taken down" : notice.status.charAt(0).toUpperCase() + notice.status.slice(1)}
        </StatusChip>
      }
    >
      {notice.status === "actioned" && (
        <div className="mt-2">
          <DataRow label="Listings removed" value={takedown.removedListings?.length ?? 0} />
          <DataRow label="Photos removed" value={takedown.objects?.length ?? 0} />
          <DataRow label="From order snapshots" value={takedown.purged?.order_snapshot_photos ?? 0} />
          {(takedown.stillReferenced?.length ?? 0) > 0 && (
            <DataRow
              label="Still named elsewhere"
              value={takedown.stillReferenced?.length}
              note={takedown.stillReferenced?.join(", ")}
            />
          )}
        </div>
      )}
    </ObjectRow>
  );
}

/**
 * Admin → Copyright (R69-dmca): notices filed from /copyright. A takedown
 * runs copyright_takedown (20261107231002): listings off the marketplace,
 * photos purged wherever they're held — order snapshots included — deleted
 * from storage and refused by the image proxy.
 */
export default async function AdminCopyrightPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string; page?: string }>;
}) {
  const { view, page: pageParam } = await searchParams;
  const page = Math.max(0, Number.parseInt(pageParam ?? "0", 10) || 0);
  const [open, closed, first] = await Promise.all([
    getCopyrightNotices("open", page),
    getCopyrightNotices("closed", page),
    // Past the first page, the oldest is still the first page's first row.
    page > 0 ? getCopyrightNotices("open", 0) : null,
  ]);
  // Open notices come oldest first, so the first page's first row is the oldest.
  const firstOpen = (first ?? open).rows[0];
  const oldest = open.total > 0 && firstOpen ? daysSince(firstOpen.created_at) : null;
  const href = (tab: "open" | "closed") => (target: number) =>
    `/admin/copyright?${new URLSearchParams({
      ...(tab === "closed" ? { view: "closed" } : {}),
      ...(target > 0 ? { page: String(target) } : {}),
    })}`;

  return (
    <>
      <PageHead
        reveal
        eyebrow="Copyright"
        figure={oldest != null ? { value: oldest, unit: oldest === 1 ? "day" : "days", label: "the oldest has waited" } : undefined}
      >
        <Statement size="s">
          {open.total > 0 ? (
            <>
              <strong>
                {open.total} {open.total === 1 ? "notice" : "notices"} open,
              </strong>{" "}
              oldest first.
            </>
          ) : (
            <>
              <strong>Nothing</strong> is waiting.
            </>
          )}
        </Statement>
        <PageSub keep>Notices from rights holders. A complete notice gets a takedown; anything else is closed with a reply.</PageSub>
      </PageHead>
      <SheetTabs
        label="Copyright notices"
        initialTab={view === "closed" ? "closed" : "open"}
        tabs={[
          {
            key: "open",
            label: "Open",
            panel: open.rows.length ? (
              <>
                <RowList className="mt-4">
                  {open.rows.map((notice) => (
                    <OpenNotice key={notice.id} notice={notice} />
                  ))}
                </RowList>
                <Pager page={page} hasMore={open.hasMore} href={href("open")} prevLabel="← Back" nextLabel="More →" />
              </>
            ) : (
              <ConsoleEmpty className="mt-4" title="No open notices" body="Notices sent from /copyright land here." />
            ),
          },
          {
            key: "closed",
            label: "Closed",
            panel: closed.rows.length ? (
              <>
                <RowList className="mt-4">
                  {closed.rows.map((notice) => (
                    <ClosedNotice key={notice.id} notice={notice} />
                  ))}
                </RowList>
                <Pager page={page} hasMore={closed.hasMore} href={href("closed")} prevLabel="← Newer" nextLabel="Older →" />
              </>
            ) : (
              <ConsoleEmpty className="mt-4" title="No closed notices yet" body="Notices move here once taken down or rejected." />
            ),
          },
        ]}
      />
    </>
  );
}
