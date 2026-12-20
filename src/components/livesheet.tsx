import type { ReactNode } from "react";

import { SectionLabel } from "@/components/ui/section-label";

/* ------------------------------------------------------------------ */
/* LiveDim — the signature drafting leader line with a measured value. */
/* ------------------------------------------------------------------ */

export function LiveDim({
  label,
  value,
  live = false,
  blank = false,
  className = "",
}: {
  label: ReactNode;
  value?: ReactNode;
  /** The measured value is genuinely live — red value + pulsing dot. */
  live?: boolean;
  /** Nothing to measure yet — dashed spine, dim value. */
  blank?: boolean;
  className?: string;
}) {
  const variant = live ? " livedim--live" : blank ? " livedim--blank" : "";
  return (
    <div className={`livedim${variant} ${className}`} data-testid="live-dim">
      <SectionLabel>{label}</SectionLabel>
      {value !== undefined && <span className="val">{value}</span>}
      <span className="livedim__tick" aria-hidden="true" />
    </div>
  );
}
