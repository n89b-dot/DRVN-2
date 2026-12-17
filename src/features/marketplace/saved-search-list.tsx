"use client";

import { useState, useTransition } from "react";

import { useHydrated } from "@/lib/hooks/useHydrated";
import { readSavedSearch } from "@/lib/marketplace/saved-search";
import { marketplaceHref } from "@/lib/marketplace/state";
import { conditionLabel } from "@/lib/marketplace/taxonomy";
import type { SavedSearch } from "@/lib/database.types";

import { deleteSavedSearch, setSavedSearchAlert } from "./saved-search-actions";
import { ConfirmDialog, FieldError, Icon, Menu, ObjectRow, RowList, SwitchRow, type MenuItem } from "@/components/ui";

/**
 * Saved searches on /saved (7.2d): each row is the kept marketplace state,
 * named, with what it narrows by under the name, a "Tell me" switch and a
 * round More (Open it, Delete). The switch is the only place alerting turns
 * on; nothing opts a member in for them.
 */

const dollars = (value: string) => `$${Number(value).toLocaleString("en-US")}`;

/** What the search narrows by, under its name. Vehicle, text, category and
 *  brand are already in the name (saved-search-name.ts), so they aren't
 *  repeated. Condition and price are always said, "any" when unset. */
export function describeSearch(params: Record<string, string>): string {
  const bits: string[] = [];
  bits.push(conditionLabel(params.condition ?? null) || "Any condition");
  if (params.min && params.max) bits.push(`${dollars(params.min)}–${dollars(params.max)}`);
  else if (params.max) bits.push(`up to ${dollars(params.max)}`);
  else if (params.min) bits.push(`from ${dollars(params.min)}`);
  else bits.push("any price");
  if (params.location) bits.push(`near ${params.location}`);
  if (params.sort) bits.push(params.sort === "price_asc" ? "lowest price first" : params.sort === "price_desc" ? "highest price first" : "newest first");
  return bits.join(" · ");
}

export function SavedSearchList({ searches }: { searches: SavedSearch[] }) {
  const [pending, startTransition] = useTransition();
  // Controlled fields must not replace what was typed before hydration
  // (see useHydrated): they stay disabled until the page is live.
  const ready = useHydrated();
  const [local, setLocal] = useState(searches);
  const [failed, setFailed] = useState<{ id: string; error: string } | null>(null);
  const [deleting, setDeleting] = useState<SavedSearch | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  if (local.length === 0) return null;

  const tell = (search: SavedSearch, alert: boolean) => {
    setFailed(null);
    const fd = new FormData();
    fd.set("id", search.id);
    if (alert) fd.set("alert", "on");
    // Moves at once; put back if the save fails.
    setLocal((rows) => rows.map((row) => (row.id === search.id ? { ...row, alert } : row)));
    startTransition(async () => {
      let error: string | undefined;
      try {
        error = (await setSavedSearchAlert(fd)).error;
      } catch {
        error = "We couldn't confirm that. Try again.";
      }
      if (error) {
        setLocal((rows) => rows.map((row) => (row.id === search.id ? { ...row, alert: !alert } : row)));
        setFailed({ id: search.id, error: `That didn't save, so the switch is back as it was. ${error}` });
      }
    });
  };

  return (
    <>
      <RowList>
        {local.map((search) => {
          const state = readSavedSearch(search.params);
          const items: MenuItem[] = [];
          if (state) items.push({ key: "open", label: "Open it", href: marketplaceHref(state) });
          items.push({ key: "delete", label: "Delete", onSelect: () => { setDeleteError(null); setDeleting(search); } });
          return (
            <ObjectRow
              key={search.id}
              as="div"
              title={search.name}
              meta={state ? describeSearch(search.params) : "Saved in an older form. Save it again from the Marketplace to be told of new matches."}
              actions={
                <span className="flex items-center gap-4">
                  <SwitchRow
                    inline
                    label="Tell me"
                    aria-label={`Tell me about new matches for ${search.name}`}
                    checked={search.alert}
                    disabled={pending || !ready || !state}
                    onChange={(event) => tell(search, event.target.checked)}
                  />
                  <Menu label={`More for ${search.name}`} opener={<Icon name="more" className="h-5 w-5" />} round form="actions" items={items} />
                </span>
              }
            >
              {failed?.id === search.id && <FieldError className="mt-2">{failed.error}</FieldError>}
            </ObjectRow>
          );
        })}
      </RowList>
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => {
          if (!open) setDeleting(null);
        }}
        title="Delete this search?"
        consequences={[`“${deleting?.name ?? ""}” leaves Saved`, "You're no longer told of its new matches"]}
        confirmLabel="Delete it"
        cancelLabel="Keep it"
        destructive
        pending={pending}
        error={deleteError}
        onConfirm={() => {
          const search = deleting;
          if (!search) return;
          const fd = new FormData();
          fd.set("id", search.id);
          startTransition(async () => {
            let error: string | undefined;
            try {
              error = (await deleteSavedSearch(fd)).error;
            } catch {
              error = "We couldn't confirm it was deleted. Try again.";
            }
            if (error) {
              setDeleteError(error);
              return;
            }
            setLocal((rows) => rows.filter((row) => row.id !== search.id));
            setDeleting(null);
          });
        }}
      />
    </>
  );
}
