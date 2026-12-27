"use client";

import type { ComponentPropsWithRef } from "react";

import { cx } from "@/lib/format";

import { Pressable } from "./pressable";

/**
 * The small round button on a photo's top-right corner: take away a photo
 * that is about to be sent. An icon in a 24px badge with a larger invisible
 * touch area; name it with `aria-label`.
 *
 * Not for a photo being edited in place (a part's or a car's): that photo
 * has one control, its menu (EditablePhotos).
 */
export function PhotoAction({ className, ...rest }: ComponentPropsWithRef<"button">) {
  return <Pressable {...rest} className={cx("thumb__x disabled:opacity-30", className)} />;
}
