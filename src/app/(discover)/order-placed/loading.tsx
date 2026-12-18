import { SkeletonPage } from "@/components/ui";

/** An order placed while it loads: rows (Tuner 7.3f). Its own, not the group's: a
 *  loading frame for the whole group would be drawn first on the way to a
 *  part from another group, and the part's photo would have nothing to grow
 *  into (round 9). */
export default function Loading() {
  return <SkeletonPage label="Loading your order" />;
}
