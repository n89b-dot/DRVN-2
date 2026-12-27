"use client";

import type { ReactNode } from "react";

import { FieldHint } from "./field-message";
import { Icon } from "./icons";
import { Menu, type MenuItem } from "./menu";
import { PhotoTag, PhotoTile, photoGridClass, photoTileClass } from "./photo-grid";
import { Media } from "./primitives";
import { SortableGrid, SortableItem } from "./sortable-grid";

/** One photo being edited. `id` is whatever the caller reorders by. */
export type EditablePhoto = { id: string; url: string; alt?: string | null };

/** `ids` with the one at `from` moved to `to`. */
export function movePhoto(ids: string[], from: number, to: number): string[] {
  if (from === to || from < 0 || to < 0 || from >= ids.length || to >= ids.length) return ids;
  const next = [...ids];
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);
  return next;
}

/**
 * The photos of a part or a car while they are edited (ruling of 26
 * December 2026). Where a photo sits decides the cover: the first photo is
 * the cover and says so. A photo is dragged to reorder it (press and hold
 * on a phone), and it carries one control, a round More that opens its menu:
 * Make cover, Move earlier, Move later, Describe this photo, Delete, each
 * left out where it cannot apply. The menu makes every move a drag makes.
 * One line under the photos says the rule.
 *
 * The caller owns the photos: `onReorder` hears the whole new order (after a
 * drag or a menu move) and saves it; `onDescribe` and `onDelete` hear which
 * photo. `onFrameCover` adds Frame the cover to the first photo's menu (a
 * car). `busy` (a save or an upload under way) leaves only Describe in the
 * menu. `coverLarge` draws the first photo at twice the size (a part).
 * `below` puts a cell under a photo, inside its place in the grid (a car's
 * description field). Children are drawn after the photos, in the same grid
 * (photos still uploading).
 */
export function EditablePhotos<T extends EditablePhoto>({
  photos,
  onReorder,
  onDescribe,
  onDelete,
  onFrameCover,
  busy = false,
  coverLarge = false,
  below,
  className,
  children,
}: {
  /** In order: the first is the cover. */
  photos: T[];
  onReorder: (ids: string[]) => void;
  onDescribe: (id: string) => void;
  onDelete: (id: string) => void;
  onFrameCover?: () => void;
  busy?: boolean;
  coverLarge?: boolean;
  below?: (photo: T) => ReactNode;
  /** Layout only, on the grid. */
  className?: string;
  children?: ReactNode;
}) {
  const ids = photos.map((photo) => photo.id);

  return (
    <div>
      <SortableGrid ids={ids} onReorder={onReorder} className={photoGridClass({ editing: true, coverFirst: coverLarge }, className)}>
        {photos.map((photo, at) => {
          const n = at + 1;
          const cover = at === 0;
          const items: MenuItem[] = [];
          if (cover && onFrameCover) items.push({ key: "frame", label: "Frame the cover", onSelect: onFrameCover });
          if (!busy) {
            if (!cover) items.push({ key: "cover", label: "Make cover", onSelect: () => onReorder(movePhoto(ids, at, 0)) });
            if (!cover) items.push({ key: "earlier", label: "Move earlier", onSelect: () => onReorder(movePhoto(ids, at, at - 1)) });
            if (at < ids.length - 1) items.push({ key: "later", label: "Move later", onSelect: () => onReorder(movePhoto(ids, at, at + 1)) });
          }
          items.push({ key: "describe", label: "Describe this photo", onSelect: () => onDescribe(photo.id) });
          if (!busy) items.push({ key: "delete", label: "Delete", onSelect: () => onDelete(photo.id) });

          const tile = (
            <>
              <Media src={photo.url} alt={photo.alt || `Photo ${n}`} className="h-full w-full" role="thumb" />
              {cover && <PhotoTag aria-hidden="true">Cover</PhotoTag>}
              <Menu
                label={cover ? `More for photo ${n}, the cover` : `More for photo ${n}`}
                opener={<Icon name="more" className="h-5 w-5" />}
                round
                form="actions"
                items={items}
                className="thumb__more"
              />
            </>
          );
          const under = below?.(photo);

          return below ? (
            <SortableItem key={photo.id} id={photo.id} label={`Photo ${n}`} className="grid content-start gap-2">
              <PhotoTile>{tile}</PhotoTile>
              {under}
            </SortableItem>
          ) : (
            <SortableItem key={photo.id} id={photo.id} label={`Photo ${n}`} className={photoTileClass()}>
              {tile}
            </SortableItem>
          );
        })}
        {children}
      </SortableGrid>
      {photos.length > 0 && <FieldHint className="!mt-2">Drag to reorder. The first photo is the cover.</FieldHint>}
    </div>
  );
}
