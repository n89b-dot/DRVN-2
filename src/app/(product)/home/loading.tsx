import { SkeletonCardGrid } from "@/components/ui/skeleton";

/** Home is a page of parts: a heading, then a grid of cards. */
export default function Loading() {
  return <SkeletonCardGrid label="Loading parts" cards={8} head />;
}
