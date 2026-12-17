"use client";

import { useEffect, useState } from "react";

import { Pressable } from "@/components/ui";
import { useReportedError } from "@/lib/report-route-error";

/**
 * Last resort: an error in the root layout itself, where the app's own CSS and
 * shell may not have loaded. Deliberately self-contained: the Tuner colours
 * written out (the lint allows hex in this file), light or dark as the member
 * chose (the ls-theme cookie), the wordmark, the statement, the reference and
 * Reload, the one black button (Tuner 7.3f).
 */
const LIGHT = { canvas: "#ececea", ink: "#0b0b0b", ink3: "#636361", signal: "#ee3124", button: "#0b0b0b", buttonInk: "#f8f8f7" };
const DARK = { canvas: "#0a0a0a", ink: "#f3f3f1", ink3: "#949491", signal: "#ff4a3d", button: "#e9e9e6", buttonInk: "#0a0a0a" };

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useReportedError(error);
  const [night, setNight] = useState(false);
  useEffect(() => {
    // Read in the browser: the layout that read the cookie is what failed.
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the cookie is only readable after mount
    setNight(/(?:^|;\s*)ls-theme=night(?:;|$)/.test(document.cookie));
  }, []);
  const c = night ? DARK : LIGHT;

  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          minHeight: "100vh",
          display: "grid",
          alignItems: "center",
          background: c.canvas,
          color: c.ink,
          fontFamily: '"Inter Tight", ui-sans-serif, system-ui, sans-serif',
          padding: "32px 24px",
          boxSizing: "border-box",
        }}
      >
        <main role="alert" style={{ maxWidth: "560px", width: "100%", margin: "0 auto" }}>
          <p style={{ display: "flex", alignItems: "flex-end", gap: "3px", margin: 0, fontSize: "24px", fontWeight: 600, letterSpacing: "-0.03em" }}>
            DRVN
            <span aria-hidden style={{ width: "6px", height: "6px", borderRadius: "999px", background: c.signal, marginBottom: "4px" }} />
          </p>
          <h1 style={{ fontSize: "32px", lineHeight: 1, fontWeight: 600, letterSpacing: "-0.035em", margin: "48px 0 16px" }}>DRVN didn&apos;t start.</h1>
          <p style={{ fontSize: "16px", lineHeight: 1.5, margin: 0, color: c.ink3 }}>The app failed to start. Reloading usually clears it.</p>
          {error.digest ? <p style={{ fontSize: "13px", margin: "12px 0 0", color: c.ink3 }}>Ref {error.digest}</p> : null}
          <Pressable
            type="button"
            onClick={reset}
            style={{
              marginTop: "24px",
              minHeight: "40px",
              padding: "0 20px",
              borderRadius: "999px",
              border: 0,
              background: c.button,
              color: c.buttonInk,
              font: "inherit",
              fontSize: "15px",
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            Reload
          </Pressable>
        </main>
      </body>
    </html>
  );
}
