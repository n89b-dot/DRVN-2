
import { ButtonLink, EmptyState, PageFrame } from "@/components/ui";

export const metadata = { title: "Not found - DRVN" };

export default function ProductNotFound() {
  return (
    <PageFrame>
      <EmptyState
        mark="⌕"
        title="Not yours to see"
        className="undrawn--hero"
        action={
          <div className="mt-4 flex flex-wrap justify-center gap-3">
            <ButtonLink variant="live" href="/home">
              Home
            </ButtonLink>
            <ButtonLink variant="ghost" href="/orders">
              Your orders
            </ButtonLink>
          </div>
        }
      >
        This page doesn&apos;t exist, or it belongs to someone else — orders, listings and
        garage pages are only visible to the people on them.
      </EmptyState>
    </PageFrame>
  );
}
