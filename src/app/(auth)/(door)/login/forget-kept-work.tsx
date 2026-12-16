"use client";

import { useEffect } from "react";

import { forgetEveryCopy } from "@/lib/kept-listing";

/** Signed out: forget the unfinished listings this browser kept (6.3e). Draws nothing. */
export function ForgetKeptWork() {
  useEffect(() => {
    try {
      forgetEveryCopy(window.localStorage);
    } catch {
      // Storage refused: there is nothing kept to forget.
    }
  }, []);
  return null;
}
