"use client";

import Link from "next/link";
import type { ComponentPropsWithoutRef, MouseEvent } from "react";

const opensNothing = (event: MouseEvent) => event.preventDefault();

/**
 * A tile that is a link, drawn by its own recipe (a category's shape, a part
 * type's photo). `unavailable` is for one known to have nothing behind it: it
 * is dimmed, says it is unavailable and opens nothing, in a new tab either,
 * and it can still be reached, as an unavailable FilterLink is.
 */
export function TileLink({
  unavailable = false,
  ...rest
}: {
  /** Known to have nothing behind it: dimmed, reachable, opens nothing. */
  unavailable?: boolean;
} & Omit<ComponentPropsWithoutRef<typeof Link>, "prefetch">) {
  return (
    <Link
      prefetch={false}
      {...rest}
      {...(unavailable && { "aria-disabled": true, onClick: opensNothing, onAuxClick: opensNothing })}
    />
  );
}
