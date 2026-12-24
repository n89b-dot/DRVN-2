import { PageFrame } from "@/components/ui";
import { SkeletonCardGrid } from "@/components/ui/skeleton";

/** The Marketplace draws no title (it starts with its search), so its
 *  placeholder is the parts alone, in the page's own column. */
export default function Loading() {
  return (
    <PageFrame className="pt-4 min-[1024px]:pt-8">
      <SkeletonCardGrid label="Loading parts" cards={8} dense />
    </PageFrame>
  );
}
