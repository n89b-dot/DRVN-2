import type { ComponentPropsWithoutRef, ReactNode } from "react";

import { cx } from "@/lib/format";

import { PhotoSetButton } from "./photo-set";

/**
 * Photos as a grid of small 4:3 tiles: the evidence on an order, the photos
 * of a car or a part being edited.
 *
 * `editing` gives each tile room for its PhotoActions (two across on a
 * phone); `coverFirst` draws the first photo at twice the size, as the cover
 * is the face of the listing. `photoGridClass` and `photoTileClass` give the
 * classes to a component that draws the grid itself (SortableGrid,
 * SortableItem).
 */
export function photoGridClass({ editing = false, coverFirst = false }: { editing?: boolean; coverFirst?: boolean } = {}, className?: string) {
  return cx("thumbs", editing && "thumbs--edit", coverFirst && "thumbs--cover", className);
}

/** `editing` lets the tile show its PhotoActionBars on hover and focus. */
export function photoTileClass(editing = false, className?: string) {
  return cx("thumb", editing && "group", className);
}

export function PhotoGrid({
  editing,
  coverFirst,
  className,
  children,
}: {
  editing?: boolean;
  coverFirst?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return <div className={photoGridClass({ editing, coverFirst }, className)}>{children}</div>;
}

type TileOwn = { editing?: boolean; className?: string; children?: ReactNode };

/**
 * One photo in a PhotoGrid. With `view` it opens in the full-screen viewer,
 * as that number in the PhotoSet around the grid (never a link to a new
 * tab); `as="span"` sits inline (a photo about to be attached).
 */
export function PhotoTile(
  props:
    | (TileOwn & { view: number; title?: string })
    | (TileOwn & { view?: undefined; as?: "div" | "span" } & Omit<ComponentPropsWithoutRef<"div">, "className" | "children">)
) {
  if (props.view !== undefined) {
    const { editing, className, children, view, title } = props;
    return (
      <PhotoSetButton index={view} title={title} className={photoTileClass(editing, className)}>
        {children}
      </PhotoSetButton>
    );
  }
  const { editing, className, children, as: Tag = "div", ...rest } = props;
  return (
    <Tag {...rest} className={photoTileClass(editing, className)}>
      {children}
    </Tag>
  );
}

/** The small word on a photo's corner: "Cover", "Uploading…". `under` sets
 *  it in the row beneath the photo instead (PhotoActionBar `under`). */
export function PhotoTag({ under = false, className, children, ...rest }: { under?: boolean; className?: string; children: ReactNode } & Omit<ComponentPropsWithoutRef<"span">, "className" | "children">) {
  return (
    <span {...rest} className={cx("thumb__tag", under && "thumb__tag--under", className)}>
      {children}
    </span>
  );
}
