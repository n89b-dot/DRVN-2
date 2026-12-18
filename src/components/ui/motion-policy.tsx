"use client";

import { useEffect, type ReactNode } from "react";

import { MotionConfig, MotionGlobalConfig, useReducedMotion } from "motion/react";

/**
 * MotionPolicy — the app-level movement contract, mounted once in the root
 * layout around `{children}` (which stay server-rendered; this only adds a
 * thin client provider, not a client tree).
 *
 * DESIGN.md: when a person has asked their device for less movement, every
 * movement is a plain cut. `reducedMotion="user"` stops transform and layout
 * movement at once; skipping every Motion animation while the setting is on
 * makes the fades cuts too, and they still finish, so code waiting on an
 * animation's end still hears it. The stylesheet cuts CSS movement under the
 * same setting (`10-unlayered-motion.css`).
 */
export function MotionPolicy({ children }: { children: ReactNode }) {
  const reduced = useReducedMotion();
  useEffect(() => {
    MotionGlobalConfig.skipAnimations = reduced === true;
  }, [reduced]);
  return <MotionConfig reducedMotion="user">{children}</MotionConfig>;
}
