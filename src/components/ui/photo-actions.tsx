"use client";

import type { ComponentPropsWithRef, ReactNode } from "react";

import { cx } from "@/lib/format";

import { Pressable } from "./pressable";

/**
 * The small round buttons on a photo being edited: move it, make it the
 * cover, describe it, remove it. Each is an icon in a 24px badge with a
 * larger invisible touch area; name each one with `aria-label`.
 *
 * Alone, a `PhotoAction` sits in the photo's top-right corner. Inside a
 * `PhotoActionBar` (`inBar`) it takes its place in the row.
 */
export function photoActionClass(inBar = false, className?: string) {
  return cx("thumb__x", inBar && "!relative !top-0 !right-0", className);
}

export function PhotoAction({
  inBar = false,
  className,
  ...rest
}: {
  /** In a PhotoActionBar rather than alone in the corner. */
  inBar?: boolean;
} & ComponentPropsWithRef<"button">) {
  return <Pressable {...rest} className={photoActionClass(inBar, cx("disabled:opacity-30", className))} />;
}

const BAR: Record<"top" | "second" | "group", string> = {
  top: "thumb__ctl absolute inset-x-0 top-1 z-10 flex items-start justify-between px-1 opacity-0 transition group-hover:opacity-100 group-focus-within:opacity-100 pointer-coarse:opacity-100",
  second:
    "thumb__ctl thumb__ctl--second absolute right-1 z-10 flex opacity-0 transition group-hover:opacity-100 group-focus-within:opacity-100 pointer-coarse:opacity-100",
  group: "thumb__ctl flex",
};

/**
 * A row of PhotoActions laid over a photo, shown on hover, on focus, and
 * always on a touch screen. `top` runs across the top edge (its ends pushed
 * apart), `second` sits below it on the right, and `group` keeps a few
 * actions together inside a bar. The photo's tile needs the `group` class.
 */
export function PhotoActionBar({ row = "top", children }: { row?: "top" | "second" | "group"; children: ReactNode }) {
  return <div className={BAR[row]}>{children}</div>;
}
