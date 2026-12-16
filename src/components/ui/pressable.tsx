"use client";

import { motion, type HTMLMotionProps } from "motion/react";
import type { ComponentPropsWithRef } from "react";

import { press } from "@/lib/motion";

/**
 * A control a person presses that is drawn by its own recipe rather than as
 * a button: a photo pin, a swatch, an icon in a card's action row, a star in
 * a rating. It is a real `<button>`, `type="button"` unless told otherwise,
 * so it never submits a form by accident and always works from the keyboard.
 * `pressFeedback` gives it the system's press movement.
 *
 * Reach for `Button` / `ButtonLink` for an action that reads as a button, and
 * `TextLink` for one that reads as a link. This is for everything else.
 */
export function Pressable({
  pressFeedback = false,
  type = "button",
  ...rest
}: {
  /** The system's press movement (a small scale on tap). */
  pressFeedback?: boolean;
} & ComponentPropsWithRef<"button">) {
  if (pressFeedback) {
    return <motion.button type={type} {...press} {...(rest as HTMLMotionProps<"button">)} />;
  }
  return <button type={type} {...rest} />;
}
