import { SkeletonCardGrid } from "@/components/ui";

/** Saved parts: the cards (Tuner 7.3f). */
export default function Loading() {
  return <SkeletonCardGrid label="Loading saved parts" cards={8} head />;
}
