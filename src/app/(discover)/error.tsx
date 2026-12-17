"use client";

import { Button, ButtonLink, PageFrame, PageProblem } from "@/components/ui";
import { useReportedError } from "@/lib/report-route-error";

/**
 * The error page for the public pages: the marketplace, a part, a car, a profile, the cart. It says what happened
 * and offers Try again and a way out (Tuner 7.3f, round 9).
 */
export default function GroupError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  /** Re-fetches and re-renders the segment (Next 16.3): `reset` only re-rendered, which can't recover from a failed server read. */
  retry: () => void;
}) {
  useReportedError(error);

  return (
    <PageFrame>
      <PageProblem
        alert
        eyebrow="Something failed"
        statement={
          <>
            This page <strong>didn&apos;t load.</strong>
          </>
        }
        reference={error.digest}
        action={
          <>
            <Button variant="live" type="button" onClick={() => retry()}>
              Try again
            </Button>
            {/* A way out that doesn't run the failing read again. */}
            <ButtonLink href="/marketplace">Back to the Marketplace</ButtonLink>
          </>
        }
      >
        A read failed on our side, so nothing is shown rather than something that might be wrong. It&apos;s been logged, and trying again usually sorts it.
      </PageProblem>
    </PageFrame>
  );
}
