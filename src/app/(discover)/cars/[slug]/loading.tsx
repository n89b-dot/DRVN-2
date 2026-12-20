import { SkeletonPage } from "@/components/ui";

/** A car: its head, then its photos and parts as cards (Tuner 7.3f). */
export default function Loading() {
  return <SkeletonPage label="Loading the car" shape="cards" />;
}
