"use client";

import { useEffect } from "react";
import { Pressable } from "@/components/ui";

/**
 * Last resort: an error in the root layout itself, where the app's own CSS and
 * shell may not have loaded. Deliberately self-contained.
 */
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    // Server-relayed Sentry capture — the DSN never ships to the browser.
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

  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          minHeight: "100vh",
          display: "grid",
          placeItems: "center",
          background: "#ececea",
          color: "#0b0b0b",
          fontFamily: '"Inter Tight", ui-sans-serif, system-ui, sans-serif',
          padding: "24px",
        }}
      >
        <main style={{ maxWidth: "42ch", textAlign: "center" }}>
          <p
            style={{
              fontSize: "11px",
              fontWeight: 600,
              color: "#636361",
            }}
          >
            DRVN
          </p>
          <h1 style={{ fontSize: "24px", margin: "12px 0" }}>Something broke badly</h1>
          <p style={{ lineHeight: 1.6, color: "#636361" }}>
            The app failed to start. Reloading usually clears it.
            {error.digest ? ` (ref ${error.digest})` : ""}
          </p>
          <Pressable type="button" onClick={reset} style={{
              marginTop: "20px",
              padding: "10px 20px",
              borderRadius: "999px",
              border: 0,
              background: "#0b0b0b",
              color: "#f8f8f7",
              cursor: "pointer",
            }}>
            Reload
          </Pressable>
        </main>
      </body>
    </html>
  );
}
