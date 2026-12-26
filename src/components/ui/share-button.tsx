"use client";

import { useState } from "react";

import { Button, type ButtonSize, type ButtonVariant } from "./button";

/**
 * Share a page: the system share sheet where there is one, the clipboard
 * where there isn't. A labelled button, for places that have room for
 * words — a profile header, a build page.
 */
export function ShareButton({
  url,
  title,
  variant = "ghost",
  label = "Share",
  size = "m",
  className,
}: {
  /** Absolute, or root-relative to this origin. */
  url: string;
  /** Offered to the share sheet as the thing being shared. */
  title?: string;
  variant?: ButtonVariant;
  label?: string;
  /** The pill's size, passed to Button: `s` where it sits in a row of
   *  small ones (your own profile's head), `l` beside large ones. A quiet
   *  variant has neither. */
  size?: ButtonSize;
  className?: string;
}) {
  const [copied, setCopied] = useState(false);

  function share() {
    const absolute = url.startsWith("http") ? url : `${window.location.origin}${url}`;
    if (navigator.share) {
      // Dismissing the sheet rejects; that is a choice, not a failure.
      navigator.share({ url: absolute, title }).catch(() => {});
      return;
    }
    navigator.clipboard?.writeText(absolute).then(
      () => {
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1600);
      },
      () => {}
    );
  }

  return (
    <Button {...(variant !== "quiet" && variant !== "quiet-destructive" ? { variant, size } : { variant })} onClick={share} className={className} done={copied}>
      {/* The label changes, so the change itself is what gets announced.
          The tick is the one every "it worked" has (DESIGN.md). */}
      <span aria-live="polite">{copied ? "Link copied" : label}</span>
    </Button>
  );
}
