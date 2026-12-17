import { SkeletonPage } from "@/components/ui";

/** One order: the top block with what to do now, then its blocks in two columns (Tuner 7.3f). */
export default function Loading() {
  return <SkeletonPage label="Loading your order" shape="order" />;
}
