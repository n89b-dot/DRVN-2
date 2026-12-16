import { SkeletonCardGrid } from "@/components/ui/skeleton";

export default function Loading() {
  return <SkeletonCardGrid label="Loading parts" cards={8} head />;
}
