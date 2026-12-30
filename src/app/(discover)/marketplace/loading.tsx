import { PageFrame } from "@/components/ui";
import { SkeletonCardGrid } from "@/components/ui/skeleton";

/** Which page is coming, the front or a list, isn't known yet, so the
 *  placeholder is what both have: cards, in the page's own column. */
export default function Loading() {
  return (
    <PageFrame className="pt-1 min-[901px]:pt-6">
      <SkeletonCardGrid label="Loading parts" cards={8} dense />
    </PageFrame>
  );
}
