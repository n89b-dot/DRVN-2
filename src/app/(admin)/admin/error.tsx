"use client";

import { usePathname } from "next/navigation";

import { Button, PageProblem } from "@/components/ui";
import { useReportedError } from "@/lib/report-route-error";

import { consoleSection } from "./_components/console-frame";

/**
 * A console page whose read failed. The read layer throws rather than
 * rendering an unread queue or total as 0 (src/lib/admin/queries.ts); this
 * keeps that failure inside the console, under its nav, instead of the
 * product's error page. Its head names the section; the one way on is Try
 * again (Tuner 7.3f).
 */
export default function AdminError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  /** Re-fetches and re-renders the segment (Next 16.3). */
  retry: () => void;
}) {
  useReportedError(error);
  const pathname = usePathname();

  return (
    <PageProblem
      boxed
      alert
      eyebrow={consoleSection(pathname ?? "/admin")}
      statement={
        <>
          This page <strong>couldn&apos;t be loaded.</strong>
        </>
      }
      reference={error.digest}
      action={
        <Button variant="live" type="button" onClick={() => retry()}>
          Try again
        </Button>
      }
    >
      A read failed, so nothing here is shown rather than a figure that might be wrong. It&apos;s been logged.
    </PageProblem>
  );
}
