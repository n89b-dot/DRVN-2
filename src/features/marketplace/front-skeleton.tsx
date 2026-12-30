import { SkeletonCardGrid } from "@/components/ui/skeleton";

/** The front's place while its parts are read: the car's card, then cards. */
export function FrontSkeleton() {
  return (
    <div className="front">
      <span className="gbox block !h-64 !w-full !rounded-[var(--radius-block)]" aria-hidden="true" />
      <SkeletonCardGrid label="Loading the Marketplace" cards={8} dense />
    </div>
  );
}
