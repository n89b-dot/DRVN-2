"use client";

import { useEffect } from "react";

/**
 * Asks before you leave a form with changes that are not saved: closing the
 * tab, reloading, or going to another address. It is the browser's own
 * prompt, not a dialog, and it is there only while `unsaved` is true, so a
 * form nobody touched and a form just saved never ask.
 *
 * For a long form that saves with a button (Edit car, Edit listing). A new
 * listing keeps what was typed instead (`src/app/(product)/sell/kept-copy.ts`),
 * and a short Settings form has too little to lose to stop anyone.
 */
export function useUnsavedGuard(unsaved: boolean) {
  useEffect(() => {
    if (!unsaved) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      // Older browsers still need returnValue set to show the prompt.
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [unsaved]);
}
