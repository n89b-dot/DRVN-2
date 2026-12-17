"use client";

import { useEffect } from "react";

/**
 * An error page's report: logged in the browser and sent to our server, which
 * passes it on to Sentry (the DSN never ships to the browser). Once per error.
 */
export function useReportedError(error: Error & { digest?: string }) {
  useEffect(() => {
    console.error("[route-error]", error);
    void fetch("/api/monitoring", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        message: error.message,
        stack: error.stack,
        digest: error.digest,
        path: window.location.pathname,
      }),
    }).catch(() => {});
  }, [error]);
}
