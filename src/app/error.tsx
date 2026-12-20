"use client";

import { Button, PageFrame, PageProblem } from "@/components/ui";
import { useReportedError } from "@/lib/report-route-error";

/**
 * The error page for the landing page, sign-in, the legal and docs pages, the catalogue, and anything thrown in a group's own layout. It says what happened
 * and offers one way on (Tuner 7.3f).
 */
export default function RouteError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  /** Re-renders the segment. */
  reset: () => void;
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
          <Button variant="live" type="button" onClick={() => reset()}>
            Try again
          </Button>
        }
      >
        A read failed on our side, so nothing is shown rather than something that might be wrong. It&apos;s been logged, and trying again usually sorts it.
      </PageProblem>
    </PageFrame>
  );
}
